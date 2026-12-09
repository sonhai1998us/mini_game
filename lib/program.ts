// The round program the admin sets for rooms: each round is one game kind and a number of questions.
import { GAMES } from "./games";

export interface Program { rounds: { kind: string; count: number }[] }

export const DEFAULT_PROGRAM: Program = { rounds: [{ kind: "player", count: 5 }] };

const okCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 10;

/** A clean copy if `x` is a valid program (1–10 rounds, 1–10 questions each, known game kinds), else null. */
export function validProgram(x: unknown): Program | null {
  const rounds = (x as Program | null)?.rounds;
  if (!Array.isArray(rounds) || rounds.length < 1 || rounds.length > 10) return null;
  if (!rounds.every((r) => r && typeof r.kind === "string" && GAMES[r.kind] && okCount(r.count))) return null;
  return { rounds: rounds.map((r) => ({ kind: r.kind, count: r.count })) };
}

export const questionCount = (p: Program) => p.rounds.reduce((n, r) => n + r.count, 0);

/** Where question number `step` (0-based, across the whole program) sits: 1-based round and question. */
export function locate(p: Program, step: number) {
  if (step < 0) return null;
  let left = step;
  for (let i = 0; i < p.rounds.length; i++) {
    const r = p.rounds[i];
    if (left < r.count) return { round: i + 1, rounds: p.rounds.length, q: left + 1, qs: r.count, kind: r.kind };
    left -= r.count;
  }
  return null;
}
