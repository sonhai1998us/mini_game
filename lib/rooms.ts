// "Chơi cùng nhau": the room host runs the game (picks a puzzle from the admin's room set, sees the answer,
// watches everyone) and does not play. Players guess together; a turn ends when every player has answered
// or the 30 seconds run out. All state lives on the server; browsers fetch their own view.
import { GRACE_MS, KEYS, TURNS, TURN_MS, cell, guessRecord, points, revealHint, revealedClues, type Cell, type GuessRec, type PlayerCard } from "./game";
import { ping } from "./realtime";
import { store, type PlayerRec, type RoomRec } from "./store";
import { getPlayer } from "./uniscore";

export interface MemberView { id: string; nickname: string; answered: boolean; done: boolean; score: number; marks: number[] }
export interface PackOption { id: string; name: string; team: string; img: string; used: boolean }
export interface RoomView {
  code: string; phase: RoomRec["phase"]; game: number; turn: number; deadline: number; serverNow: number;
  hostName: string; isHost: boolean; isMember: boolean; members: MemberView[];
  me: { guesses: GuessRec[]; score: number; done: boolean; answered: boolean } | null;
  clues: (Cell | null)[]; hints: string[]; answer?: PlayerCard;
  /** Host only: every clue with how many players can see so far, and the room puzzle set to pick from. */
  host?: { cells: Cell[]; order: string[]; revealed: number; pack: PackOption[]; packSize: number; unused: number };
}

const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
export const validCode = (c: unknown): c is string => typeof c === "string" && /^[a-z0-9]{4}$/.test(c);

async function mutate(code: string, fn: (r: RoomRec, now: number) => void | Promise<void>): Promise<RoomRec> {
  const s = store();
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await s.getRoom(code);
    if (!r) throw new Error("Phòng không tồn tại");
    r.used ??= [];
    const before = JSON.stringify(r);
    const now = Date.now();
    await fn(r, now);
    if (JSON.stringify(r) === before) return r;
    r.version += 1; r.updatedAt = now;
    if (await s.updateRoom(r)) { void ping(`room-${code}`, { v: r.version }); return r; }
    await new Promise((res) => setTimeout(res, 40 + Math.random() * 80));
  }
  throw new Error("Phòng đang bận, thử lại");
}

/** End the turn when every player answered, time is up, or the host skipped; end the game after 5 turns or when nobody is left guessing. */
function advance(r: RoomRec, now: number, force = false) {
  if (r.phase !== "turn") return;
  const active = r.members.filter((m) => r.res[m.id] && !r.res[m.id].done);
  const allAnswered = active.every((m) => r.res[m.id].guesses.length >= r.turn);
  if (!force && !allAnswered && now <= r.deadline + GRACE_MS) return;
  for (const res of Object.values(r.res)) if (!res.done && res.guesses.length < r.turn) res.guesses.push({ id: null, left: 0, ok: false });
  const stillGuessing = r.members.some((m) => r.res[m.id] && !r.res[m.id].done);
  if (r.turn >= TURNS || !stillGuessing) r.phase = "end";
  else { r.turn++; r.deadline = now + TURN_MS; }
}

export async function createRoom(host: PlayerRec): Promise<RoomRec> {
  const s = store();
  for (let i = 0; i < 8; i++) {
    const now = Date.now();
    const r: RoomRec = { code: newCode(), hostId: host.id, hostName: host.nickname, used: [], phase: "lobby", game: 0, turn: 0, deadline: 0, members: [], res: {}, secret: null, version: 1, createdAt: now, updatedAt: now };
    const existing = await s.getRoom(r.code);
    if (existing && existing.phase !== "closed") continue;
    if (existing ? await s.updateRoom({ ...r, version: existing.version + 1 }) : await s.insertRoom(r)) { void ping("rooms"); return r; }
  }
  throw new Error("Không tạo được phòng, thử lại");
}

export const joinRoom = (code: string, p: PlayerRec) => mutate(code, (r) => {
  if (r.phase === "closed") throw new Error("Phòng đã đóng");
  if (p.id === r.hostId) return; // the host runs the room and does not play
  const m = r.members.find((x) => x.id === p.id);
  if (m) { m.nickname = p.nickname; return; }
  r.members.push({ id: p.id, nickname: p.nickname });
  if (r.phase === "turn" && !r.res[p.id]) r.res[p.id] = { guesses: Array.from({ length: r.turn - 1 }, () => ({ id: null, left: 0, ok: false })), score: 0, done: false };
});

export const leaveRoom = (code: string, p: PlayerRec) => mutate(code, (r, now) => {
  if (p.id === r.hostId) { r.phase = "closed"; return; }
  if (!r.members.some((m) => m.id === p.id)) return;
  r.members = r.members.filter((m) => m.id !== p.id);
  advance(r, now);
});

export async function startGame(code: string, p: PlayerRec, packId: string | null): Promise<RoomRec> {
  const s = store();
  const [room, pack] = await Promise.all([s.getRoom(code), s.listPack()]);
  if (!room) throw new Error("Phòng không tồn tại");
  if (room.hostId !== p.id) throw new Error("Chỉ chủ phòng mới bắt đầu được");
  if (!pack.length) throw new Error("Admin chưa soạn bộ đề cho phòng chơi");
  const used = new Set(room.used ?? []);
  const fresh = pack.filter((x) => !used.has(x.id));
  const item = packId ? pack.find((x) => x.id === packId) : (fresh.length ? fresh : pack)[Math.floor(Math.random() * (fresh.length || pack.length))];
  if (!item) throw new Error("Không tìm thấy đề này trong bộ đề");
  return mutate(code, (r, now) => {
    if (r.phase === "turn") return;
    if (!r.members.length) throw new Error("Chưa có người chơi nào trong phòng");
    r.game += 1; r.phase = "turn"; r.turn = 1; r.deadline = now + TURN_MS;
    r.secret = { playerId: item.playerId, order: item.order, snap: item.snap, answer: item.answer };
    r.used = [...new Set([...(r.used ?? []), item.id])];
    r.res = Object.fromEntries(r.members.map((m) => [m.id, { guesses: [], score: 0, done: false }]));
  });
}

export const skipTurn = (code: string, p: PlayerRec, game: number, turn: number) => mutate(code, (r, now) => {
  if (r.hostId !== p.id) throw new Error("Chỉ chủ phòng mới chuyển lượt được");
  if (r.phase === "turn" && r.game === game && r.turn === turn) advance(r, now, true);
});

export async function guessInRoom(code: string, p: PlayerRec, game: number, turn: number, guessId: string | null): Promise<RoomRec> {
  const g = guessId ? await getPlayer(guessId) : null;
  if (guessId && !g) throw new Error("Không tìm thấy cầu thủ");
  return mutate(code, (r, now) => {
    advance(r, now);
    if (r.phase !== "turn" || r.game !== game || r.turn !== turn || !r.secret) return;
    const res = r.res[p.id];
    if (!res || res.done || res.guesses.length >= r.turn) return;
    if (g && res.guesses.some((x) => x.id === g.id)) throw new Error("Bạn đã đoán cầu thủ này rồi");
    const left = Math.max(0, (r.deadline - now) / 1000);
    const rec = guessRecord(g, { id: r.secret.playerId, snap: r.secret.snap }, left);
    res.guesses.push(rec);
    if (rec.ok) { res.done = true; res.score = points(r.turn, left); }
    advance(r, now);
  });
}

/** Reading a room also settles an expired turn, so the game moves on even if nobody presses anything. */
export async function readRoom(code: string): Promise<RoomRec | null> {
  const r = await store().getRoom(code);
  if (!r) return null;
  if (r.phase === "turn" && Date.now() > r.deadline + GRACE_MS) return mutate(code, (x, now) => advance(x, now));
  return r;
}

export async function roomView(r: RoomRec, viewer: PlayerRec | null): Promise<RoomView> {
  const isHost = !!viewer && viewer.id === r.hostId;
  const mine = viewer && !isHost ? r.res[viewer.id] : undefined;
  const ended = r.phase === "end";
  const members: MemberView[] = r.members.map((m) => {
    const x = r.res[m.id];
    return { id: m.id, nickname: m.nickname, answered: (x?.guesses.length ?? 0) >= r.turn, done: !!x?.done, score: x?.score ?? 0, marks: (x?.guesses ?? []).map((g) => (g.ok ? 2 : g.id ? 1 : 0)) };
  });
  if (ended) members.sort((a, b) => b.score - a.score || a.marks.length - b.marks.length);
  const showAll = ended || !!mine?.done;
  const revealed = r.phase === "turn" ? r.turn + 1 : ended ? 6 : 0;
  const view: RoomView = {
    code: r.code, phase: r.phase, game: r.game, turn: r.turn, deadline: r.deadline, serverNow: Date.now(),
    hostName: r.hostName ?? "", isHost, isMember: !!viewer && r.members.some((m) => m.id === viewer.id), members,
    me: mine ? { guesses: mine.guesses, score: mine.score, done: mine.done, answered: mine.guesses.length >= r.turn } : null,
    clues: r.secret ? revealedClues(r.secret.order, r.secret.snap, showAll ? 6 : revealed) : [null, null, null, null, null, null],
    hints: r.secret ? revealHint(r.secret.order) : [],
    answer: (showAll || isHost) && r.secret ? r.secret.answer : undefined,
  };
  if (isHost) {
    const pack = await store().listPack();
    const used = new Set(r.used ?? []);
    view.host = {
      cells: r.secret ? KEYS.map((k) => cell(k, r.secret!.snap)) : [],
      order: r.secret ? r.secret.order : [],
      revealed: Math.min(6, revealed),
      pack: pack.map((x) => ({ id: x.id, name: x.answer.name, team: x.answer.team, img: x.answer.img, used: used.has(x.id) })),
      packSize: pack.length,
      unused: pack.filter((x) => !used.has(x.id)).length,
    };
  }
  return view;
}

export async function openRoomsList() {
  return (await store().openRooms()).map((r) => ({
    code: r.code, phase: r.phase, turn: r.turn, players: r.members.length, host: r.hostName ?? "Chủ phòng", updatedAt: r.updatedAt,
  }));
}
