// "Chơi cùng nhau": a room plays one mystery player together. A turn ends when every member has answered
// or the 30 seconds run out. All state lives on the server; browsers fetch their own view.
import { DEFAULT_ORDER, GRACE_MS, TURNS, TURN_MS, cardOf, guessRecord, points, revealHint, revealedClues, snapOf, type Cell, type GuessRec, type PlayerCard } from "./game";
import { ping } from "./realtime";
import { store, type PlayerRec, type RoomRec } from "./store";
import { POPULAR_IDS, getPlayer } from "./uniscore";

export interface MemberView { id: string; nickname: string; isHost: boolean; answered: boolean; done: boolean; score: number; marks: number[] }
export interface RoomView {
  code: string; phase: RoomRec["phase"]; game: number; turn: number; deadline: number; serverNow: number;
  isHost: boolean; isMember: boolean; members: MemberView[];
  me: { guesses: GuessRec[]; score: number; done: boolean; answered: boolean } | null;
  clues: (Cell | null)[]; hints: string[]; answer?: PlayerCard;
}

const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
export const validCode = (c: unknown): c is string => typeof c === "string" && /^[a-z0-9]{4}$/.test(c);

async function mutate(code: string, fn: (r: RoomRec, now: number) => void | Promise<void>): Promise<RoomRec> {
  const s = store();
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await s.getRoom(code);
    if (!r) throw new Error("Phòng không tồn tại");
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

/** End the turn when everyone answered or time is up; end the game after 5 turns or when nobody is left guessing. */
function advance(r: RoomRec, now: number) {
  if (r.phase !== "turn") return;
  const active = r.members.filter((m) => !r.res[m.id]?.done);
  const allAnswered = active.every((m) => (r.res[m.id]?.guesses.length ?? 0) >= r.turn);
  if (!allAnswered && now <= r.deadline + GRACE_MS) return;
  for (const res of Object.values(r.res)) if (!res.done && res.guesses.length < r.turn) res.guesses.push({ id: null, left: 0, ok: false });
  const stillGuessing = r.members.some((m) => !r.res[m.id]?.done);
  if (r.turn >= TURNS || !stillGuessing) r.phase = "end";
  else { r.turn++; r.deadline = now + TURN_MS; }
}

export async function createRoom(host: PlayerRec): Promise<RoomRec> {
  const s = store();
  for (let i = 0; i < 8; i++) {
    const now = Date.now();
    const r: RoomRec = { code: newCode(), hostId: host.id, phase: "lobby", game: 0, turn: 0, deadline: 0, members: [host], res: {}, secret: null, version: 1, createdAt: now, updatedAt: now };
    const existing = await s.getRoom(r.code);
    if (existing && existing.phase !== "closed") continue;
    if (existing ? await s.updateRoom({ ...r, version: existing.version + 1 }) : await s.insertRoom(r)) { void ping("rooms"); return r; }
  }
  throw new Error("Không tạo được phòng, thử lại");
}

export const joinRoom = (code: string, p: PlayerRec) => mutate(code, (r) => {
  if (r.phase === "closed") throw new Error("Phòng đã đóng");
  const m = r.members.find((x) => x.id === p.id);
  if (m) { m.nickname = p.nickname; return; }
  r.members.push({ id: p.id, nickname: p.nickname });
  if (r.phase === "turn" && !r.res[p.id]) r.res[p.id] = { guesses: Array.from({ length: r.turn - 1 }, () => ({ id: null, left: 0, ok: false })), score: 0, done: false };
});

export const leaveRoom = (code: string, p: PlayerRec) => mutate(code, (r, now) => {
  if (!r.members.some((m) => m.id === p.id)) return;
  r.members = r.members.filter((m) => m.id !== p.id);
  if (!r.members.length) { r.phase = "closed"; return; }
  if (r.hostId === p.id) r.hostId = r.members[0].id; // hand the room over instead of stalling it
  advance(r, now);
});

export async function startGame(code: string, p: PlayerRec): Promise<RoomRec> {
  const cur = await store().currentRound();
  const pool = POPULAR_IDS.filter((id) => id !== cur?.playerId);
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const info = await getPlayer(pick);
  if (!info) throw new Error("Không lấy được dữ liệu cầu thủ, thử lại");
  return mutate(code, (r, now) => {
    if (r.hostId !== p.id) throw new Error("Chỉ chủ phòng mới bắt đầu được");
    if (r.phase === "turn") return;
    r.game += 1; r.phase = "turn"; r.turn = 1; r.deadline = now + TURN_MS;
    r.secret = { playerId: info.id, order: DEFAULT_ORDER, snap: snapOf(info), answer: cardOf(info) };
    r.res = Object.fromEntries(r.members.map((m) => [m.id, { guesses: [], score: 0, done: false }]));
  });
}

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

export function roomView(r: RoomRec, viewer: PlayerRec | null): RoomView {
  const mine = viewer ? r.res[viewer.id] : undefined;
  const ended = r.phase === "end";
  const meDone = !!mine?.done;
  const members: MemberView[] = r.members.map((m) => {
    const x = r.res[m.id];
    return { id: m.id, nickname: m.nickname, isHost: m.id === r.hostId, answered: (x?.guesses.length ?? 0) >= r.turn, done: !!x?.done, score: x?.score ?? 0, marks: (x?.guesses ?? []).map((g) => (g.ok ? 2 : g.id ? 1 : 0)) };
  });
  if (ended) members.sort((a, b) => b.score - a.score || a.marks.length - b.marks.length);
  const showAll = ended || meDone;
  return {
    code: r.code, phase: r.phase, game: r.game, turn: r.turn, deadline: r.deadline, serverNow: Date.now(),
    isHost: !!viewer && viewer.id === r.hostId, isMember: !!viewer && r.members.some((m) => m.id === viewer.id), members,
    me: mine ? { guesses: mine.guesses, score: mine.score, done: mine.done, answered: mine.guesses.length >= r.turn } : null,
    clues: r.secret ? revealedClues(r.secret.order, r.secret.snap, showAll ? 6 : r.phase === "turn" ? r.turn + 1 : 0) : [null, null, null, null, null, null],
    hints: r.secret ? revealHint(r.secret.order) : [],
    answer: showAll && r.secret ? r.secret.answer : undefined,
  };
}

export async function openRoomsList() {
  return (await store().openRooms()).filter((r) => r.members.length > 0).map((r) => ({
    code: r.code, phase: r.phase, turn: r.turn, players: r.members.length,
    host: r.members.find((m) => m.id === r.hostId)?.nickname ?? "Người chơi", updatedAt: r.updatedAt,
  }));
}
