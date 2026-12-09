// "Đề đang mở": one round at a time, each player plays it once. The server keeps the answer and the clock.
import { GRACE_MS, TURNS, TURN_MS, guessRecord, points, revealHint, revealedClues, type Cell, type GuessRec, type PlayerCard } from "./game";
import { store, type PlayRec, type PlayerRec, type RoundRec } from "./store";
import { getPlayer } from "./uniscore";

export interface PlayView {
  status: PlayRec["status"]; turn: number; deadline: number; score: number;
  guesses: GuessRec[]; clues: (Cell | null)[]; answer?: PlayerCard;
}
export interface RoundView { id: string; n: number; startedAt: number; ended: boolean; preview: boolean }
export interface DailyView { round: RoundView | null; play: PlayView | null; hints: string[]; serverNow: number }

export const roundView = (r: RoundRec): RoundView => ({ id: r.id, n: r.n, startedAt: r.startedAt, ended: !!r.endedAt, preview: !!r.preview });

/** Apply timeouts for turns whose clock ran out while nobody was looking. */
export function advance(p: PlayRec, now: number): boolean {
  let changed = false;
  while (p.status === "playing" && now > p.deadline + GRACE_MS) {
    p.guesses.push({ id: null, left: 0, ok: false });
    changed = true;
    if (p.turn >= TURNS) { p.status = "lost"; p.score = 0; p.finishedAt = p.deadline; }
    else { p.turn++; p.deadline += TURN_MS; }
  }
  return changed;
}

export function playView(r: RoundRec, p: PlayRec): PlayView {
  const done = p.status !== "playing";
  return {
    status: p.status, turn: p.turn, deadline: p.deadline, score: p.score, guesses: p.guesses,
    clues: revealedClues(r.order, r.snap, done ? 6 : p.turn + 1),
    answer: done ? r.answer : undefined,
  };
}

export async function resolveRound(id: string | null): Promise<RoundRec | null> {
  const s = store();
  if (id) return s.getRound(id);
  return s.currentRound();
}

export async function dailyView(round: RoundRec | null, player: PlayerRec | null): Promise<DailyView> {
  const now = Date.now();
  if (!round) return { round: null, play: null, hints: [], serverNow: now };
  let play: PlayView | null = null;
  if (player) {
    const p = await store().getPlay(round.id, player.id);
    if (p) {
      if (advance(p, now)) await store().savePlay(p);
      play = playView(round, p);
    }
  }
  return { round: roundView(round), play, hints: revealHint(round.order), serverNow: now };
}

export async function startPlay(round: RoundRec, player: PlayerRec): Promise<void> {
  const s = store();
  if (await s.getPlay(round.id, player.id)) return;
  if (round.endedAt && !round.preview) throw new Error("Đề này đã kết thúc");
  const now = Date.now();
  await s.savePlay({ roundId: round.id, playerId: player.id, status: "playing", turn: 1, deadline: now + TURN_MS, guesses: [], score: 0, startedAt: now });
}

export async function guessPlay(round: RoundRec, player: PlayerRec, turn: number, guessId: string | null): Promise<void> {
  const s = store();
  const p = await s.getPlay(round.id, player.id);
  if (!p) throw new Error("Chưa bắt đầu");
  const now = Date.now();
  advance(p, now);
  if (p.status === "playing" && p.turn === turn) {
    const g = guessId ? await getPlayer(guessId) : null;
    if (guessId && !g) throw new Error("Không tìm thấy cầu thủ");
    if (g && p.guesses.some((x) => x.id === g.id)) throw new Error("Bạn đã đoán cầu thủ này rồi");
    const left = Math.max(0, (p.deadline - now) / 1000);
    const rec = guessRecord(g, { id: round.playerId, snap: round.snap }, left);
    p.guesses.push(rec);
    if (rec.ok) { p.status = "won"; p.score = points(p.turn, left); p.finishedAt = now; }
    else if (p.turn >= TURNS) { p.status = "lost"; p.score = 0; p.finishedAt = now; }
    else { p.turn++; p.deadline = now + TURN_MS; }
  }
  await s.savePlay(p);
}

export async function leaderboard(round: RoundRec) {
  const plays = (await store().listPlays(round.id)).filter((p) => p.status !== "playing");
  const names = await store().nicknames(plays.map((p) => p.playerId));
  return plays
    .map((p) => ({ playerId: p.playerId, nickname: names[p.playerId] || "Người chơi", score: p.score, won: p.status === "won", turns: p.guesses.length, finishedAt: p.finishedAt ?? 0, marks: p.guesses.map((g) => (g.ok ? 2 : g.id ? 1 : 0)) }))
    .sort((a, b) => b.score - a.score || a.turns - b.turns || a.finishedAt - b.finishedAt);
}
