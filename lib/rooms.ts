// "Chơi cùng nhau": the room host runs the game (picks a puzzle from the admin's room set, sees the answer,
// watches everyone) and does not play. Players guess together; a turn ends when every player has answered
// or the 30 seconds run out. All state lives on the server; browsers fetch their own view.
import { GRACE_MS, TURN_MS, type Cell, type GuessRec } from "./game";
import { gameOf } from "./games";
import type { AnswerCard, Choice, GameInfo } from "./games/types";
import { DEFAULT_PROGRAM, locate, questionCount } from "./program";
import { ping } from "./realtime";
import { store, type PlayerRec, type RoomRec } from "./store";

export interface MemberView {
  id: string; nickname: string; answered: boolean; done: boolean; score: number; total: number; marks: number[];
  /** Sealed games, once the question ended: what this member answered (null: no answer). */
  guess?: string | null;
}
export interface RoomView {
  code: string; phase: RoomRec["phase"]; game: number; turn: number; deadline: number; serverNow: number;
  hostName: string; isHost: boolean; isMember: boolean; members: MemberView[];
  me: { guesses: GuessRec[]; score: number; done: boolean; answered: boolean } | null;
  /** Where the session is in the program (1-based); null before the first question of a session. */
  progress: { round: number; rounds: number; q: number; qs: number; finished: boolean } | null;
  /** The current question's game (labels, turns, answer input). */
  info: GameInfo | null;
  clues: (Cell | null)[]; hints: string[]; answer?: AnswerCard;
  /** Answer options while a list-answered game (club grid) is being played. */
  choices?: Choice[];
  /** Game-specific question screen data (GameDef.scene), never the answer. */
  scene?: unknown;
  /** Host only: the clues (null where players cannot see one yet), the 0-based reveal position of each column, and how many players can see so far. */
  host?: { cells: (Cell | null)[]; step: number[]; revealed: number; program: { kind: string; name: string; count: number }[] };
}

const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
export const validCode = (c: unknown): c is string => typeof c === "string" && /^[a-z0-9]{4}$/.test(c);

/** Bring rooms stored before games/programs existed up to the current shape (read side only; saved on the next write). */
export function normalizeRoom(r: RoomRec): RoomRec {
  r.used = (r.used ?? []).map((k) => (k.includes(":") ? k : "player:" + k));
  r.program ??= null;
  r.step ??= 0;
  r.total ??= {};
  r.shown ??= [];
  if (r.secret && !(r.secret as { kind?: string }).kind) r.secret = { kind: "player", key: "", data: r.secret };
  return r;
}

async function mutate(code: string, fn: (r: RoomRec, now: number) => void | Promise<void>): Promise<RoomRec> {
  const s = store();
  for (let attempt = 0; attempt < 6; attempt++) {
    const raw = await s.getRoom(code);
    if (!raw) throw new Error("Phòng không tồn tại");
    const r = normalizeRoom(raw);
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
  if (r.turn >= (r.secret ? gameOf(r.secret.kind).turns : 5) || !stillGuessing) {
    r.phase = "end";
    for (const [id, x] of Object.entries(r.res)) r.total[id] = (r.total[id] ?? 0) + x.score;
  }
  else { r.turn++; r.deadline = now + TURN_MS; }
}

export async function createRoom(host: PlayerRec): Promise<RoomRec> {
  const s = store();
  for (let i = 0; i < 8; i++) {
    const now = Date.now();
    const r: RoomRec = { code: newCode(), hostId: host.id, hostName: host.nickname, used: [], phase: "lobby", game: 0, turn: 0, deadline: 0, members: [], res: {}, secret: null, program: null, step: 0, total: {}, shown: [], version: 1, createdAt: now, updatedAt: now };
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

export async function startGame(code: string, p: PlayerRec): Promise<RoomRec> {
  const raw = await store().getRoom(code);
  if (!raw) throw new Error("Phòng không tồn tại");
  const room = normalizeRoom(raw);
  if (room.hostId !== p.id) throw new Error("Chỉ chủ phòng mới bắt đầu được");
  if (room.phase === "turn") return room;
  // New session from the lobby, after the last question, or for a room from before programs existed; else the next question.
  const fresh = room.phase === "lobby" || !room.program || room.step + 1 >= questionCount(room.program);
  const program = fresh ? (await store().getProgram()) ?? DEFAULT_PROGRAM : room.program!;
  const step = fresh ? 0 : room.step + 1;
  const kind = locate(program, step)!.kind;
  const picked = await gameOf(kind).pick(new Set(room.used), new Set(fresh ? [] : room.shown));
  if (!picked) throw new Error(kind === "player" ? "Admin chưa soạn bộ đề cho phòng chơi" : "Không lấy được câu hỏi, thử lại");
  return mutate(code, (r, now) => {
    if (r.phase === "turn" || r.game !== room.game) return; // someone already moved the room on
    if (!r.members.length) throw new Error("Chưa có người chơi nào trong phòng");
    if (fresh) { r.program = program; r.total = {}; r.shown = []; }
    r.step = step;
    r.game += 1; r.phase = "turn"; r.turn = 1; r.deadline = now + TURN_MS;
    r.secret = { kind, key: picked.key, data: picked.secret };
    r.used = [...new Set([...r.used, picked.key])];
    const who = gameOf(kind).subject?.(picked.secret);
    if (who) r.shown = [...new Set([...r.shown, who])];
    r.res = Object.fromEntries(r.members.map((m) => [m.id, { guesses: [], score: 0, done: false }]));
  });
}

export const skipTurn = (code: string, p: PlayerRec, game: number, turn: number) => mutate(code, (r, now) => {
  if (r.hostId !== p.id) throw new Error("Chỉ chủ phòng mới chuyển lượt được");
  if (r.phase === "turn" && r.game === game && r.turn === turn) advance(r, now, true);
});

export const LATE = "Đã sang lượt mới trước khi câu trả lời tới nơi, lượt đó không được tính";

export async function guessInRoom(code: string, p: PlayerRec, game: number, turn: number, answer: string | null): Promise<RoomRec> {
  const before = await store().getRoom(code);
  const secret = before ? normalizeRoom(before).secret : null;
  // Grade outside the lock (it may fetch); the result only counts if the question is still the same one.
  const graded = answer && secret ? await gameOf(secret.kind).check(secret.data, answer, turn, 0) : null;
  return mutate(code, async (r, now) => {
    advance(r, now);
    if (r.phase !== "turn" || r.game !== game || r.turn !== turn || !r.secret || r.secret.key !== secret?.key) {
      // A double tap after this player's own answer moved the turn on is harmless; otherwise the host or the clock beat the answer.
      if (r.game === game && r.res[p.id]?.guesses[turn - 1]?.id) return;
      throw new Error(LATE);
    }
    const res = r.res[p.id];
    if (!res || res.done || res.guesses.length >= r.turn) return;
    if (!answer || !graded) { res.guesses.push({ id: null, left: 0, ok: false }); advance(r, now); return; }
    if (res.guesses.some((x) => x.id === graded.rec.id)) throw new Error("Bạn đã trả lời đáp án này rồi");
    const left = Math.max(0, (r.deadline - now) / 1000);
    const { rec, done, score } = await gameOf(r.secret.kind).check(r.secret.data, answer, r.turn, left);
    res.guesses.push(rec);
    if (done) { res.done = true; res.score = score; }
    advance(r, now);
  });
}

/** Reading a room also settles an expired turn, so the game moves on even if nobody presses anything. */
export async function readRoom(code: string): Promise<RoomRec | null> {
  const raw = await store().getRoom(code);
  if (!raw) return null;
  const r = normalizeRoom(raw);
  if (r.phase === "turn" && Date.now() > r.deadline + GRACE_MS) return mutate(code, (x, now) => advance(x, now));
  return r;
}

export async function roomView(raw: RoomRec, viewer: PlayerRec | null): Promise<RoomView> {
  const r = normalizeRoom(raw);
  const isHost = !!viewer && viewer.id === r.hostId;
  const mine = viewer && !isHost ? r.res[viewer.id] : undefined;
  const ended = r.phase === "end";
  const g = r.secret ? gameOf(r.secret.kind) : null;
  const data = r.secret?.data;
  // Sealed games (one guess, scored by closeness): a score or a mark would give the answer away, so until the end only "answered" shows.
  const sealed = !!g?.sealed && r.phase === "turn";
  const members: MemberView[] = r.members.map((m) => {
    const x = r.res[m.id];
    const v: MemberView = { id: m.id, nickname: m.nickname, answered: (x?.guesses.length ?? 0) >= r.turn, done: !!x?.done, score: x?.score ?? 0, total: r.total[m.id] ?? 0, marks: (x?.guesses ?? []).map((g) => (g.ok ? 2 : g.id ? 1 : 0)) };
    if (sealed) Object.assign(v, { done: false, score: 0, marks: [] });
    if (g?.sealed && ended) v.guess = x?.guesses[0]?.id ?? null;
    return v;
  });
  const at = r.program ? locate(r.program, r.step) : null;
  const finished = ended && !!r.program && r.step + 1 >= questionCount(r.program);
  // Rank by the session total shown next to each name (it already includes this question once ended); legacy rooms have no program.
  if (ended && r.program) members.sort((a, b) => b.total - a.total || b.score - a.score);
  else if (ended) members.sort((a, b) => b.score - a.score || a.marks.length - b.marks.length);
  const all = g ? g.labels.length : 0;
  const showAll = ended || (!sealed && !!mine?.done);
  const revealed = r.phase === "turn" ? r.turn + 1 : ended ? all : 0;
  const view: RoomView = {
    code: r.code, phase: r.phase, game: r.game, turn: r.turn, deadline: r.deadline, serverNow: Date.now(),
    hostName: r.hostName ?? "", isHost, isMember: !!viewer && r.members.some((m) => m.id === viewer.id), members,
    progress: at && r.secret ? { round: at.round, rounds: at.rounds, q: at.q, qs: at.qs, finished } : null,
    me: mine ? (sealed
      ? { guesses: mine.guesses.map((x) => ({ id: x.id, left: 0, ok: false })), score: 0, done: false, answered: mine.guesses.length >= r.turn }
      : { guesses: mine.guesses, score: mine.score, done: mine.done, answered: mine.guesses.length >= r.turn }) : null,
    info: g ? { kind: g.kind, name: g.name, input: g.input, labels: g.labels, turns: g.turns } : null,
    clues: g ? g.clues(data, showAll ? all : revealed) : [],
    hints: g ? g.hints(data) : [],
    answer: showAll && g ? g.answer(data) : undefined, // the host too only learns it when the question ends
  };
  if (g?.choices && r.phase === "turn") view.choices = g.choices();
  if (g?.scene) view.scene = g.scene(data);
  if (isHost) {
    const program = r.program ?? (await store().getProgram()) ?? DEFAULT_PROGRAM;
    const hc = g ? g.hostCells(data) : { cells: [], step: [] };
    view.host = {
      // While a question runs the host sees only what players see; the reveal step still says when each column flips.
      cells: hc.cells.map((c, i) => (r.phase !== "turn" || hc.step[i] < revealed ? c : null)), step: hc.step, revealed: Math.min(all, revealed),
      program: program.rounds.map((x) => ({ kind: x.kind, name: gameOf(x.kind).name, count: x.count })),
    };
  }
  return view;
}

export async function openRoomsList() {
  return (await store().openRooms()).map((r) => ({
    code: r.code, phase: r.phase, turn: r.turn, players: r.members.length, host: r.hostName ?? "Chủ phòng", updatedAt: r.updatedAt,
  }));
}
