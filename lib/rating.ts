// "Đoán rating" rules that need no network: which match stats a question shows, rounding and scoring.

/** One player's stats in one match: uniscore's arrangement groups (match_stat, attacking_stat…) flattened. */
export type RawStats = Record<string, number | string>;
export interface StatCell { key: string; text: string }

const num = (raw: RawStats, k: string) => { const v = raw[k]; return typeof v === "number" ? v : Number(v) || 0; };
const has = (raw: RawStats, ...ks: string[]) => ks.every((k) => raw[k] !== undefined && raw[k] !== null);
/** "3/8" strings (duels) as [won, total]. */
const frac = (v: unknown): [number, number] => { const [a, b] = String(v ?? "").split("/").map(Number); return [a || 0, b || 0]; };

type Def = { key: string; ok: (r: RawStats) => boolean; cell: (r: RawStats) => { text: string; nonZero: boolean } };
const one = (key: string, text: (n: number) => string): Def => ({
  key, ok: (r) => has(r, key), cell: (r) => { const n = num(r, key); return { text: text(n), nonZero: n !== 0 }; },
});
/** A count out of a total, shown and picked as a single cell. */
const pair = (key: string, part: string, text: (a: number, b: number) => string): Def => ({
  key, ok: (r) => has(r, key, part), cell: (r) => { const a = num(r, part), b = num(r, key); return { text: text(a, b), nonZero: a !== 0 || b !== 0 }; },
});
const ratio = (key: string, text: (a: number, b: number) => string): Def => ({
  key, ok: (r) => has(r, key), cell: (r) => { const [a, b] = frac(r[key]); return { text: text(a, b), nonZero: b > 0 }; },
});

// The spec's catalogue (§4.3), in its order. Never the rating itself.
const CATALOGUE: Def[] = [
  one("minutes_played", (n) => `${n} phút`),
  one("goals", (n) => `${n} bàn`),
  one("assists", (n) => `${n} kiến tạo`),
  one("xg", (n) => `xG ${n.toFixed(2)}`),
  pair("shots", "shots_on_target", (a, b) => `${a}/${b} cú sút trúng đích`),
  one("blocked_shots", (n) => `${n} cú sút bị chặn`),
  one("offsides", (n) => `${n} lần việt vị`),
  pair("passes", "passes_accuracy", (a, b) => `${a}/${b} đường chuyền chính xác`),
  one("key_passes", (n) => `${n} đường chuyền tạo cơ hội`),
  pair("crosses", "crosses_accuracy", (a, b) => `${a}/${b} quả tạt chính xác`),
  pair("long_balls", "long_balls_accuracy", (a, b) => `${a}/${b} đường chuyền dài chính xác`),
  pair("tackles", "tackles_won", (a, b) => `${a}/${b} tắc bóng thành công`),
  one("interceptions", (n) => `${n} lần cắt bóng`),
  one("clearances", (n) => `${n} lần phá bóng`),
  one("blocks", (n) => `${n} lần chặn bóng`),
  one("recoveries", (n) => `${n} lần thu hồi bóng`),
  ratio("duels_won", (a, b) => `${a}/${b} pha tranh chấp thắng`),
  ratio("aerial_duels_won", (a, b) => `${a}/${b} pha không chiến thắng`),
  one("big_chances", (n) => `${n} cơ hội lớn tạo ra`),
  one("big_chances_missed", (n) => `bỏ lỡ ${n} cơ hội lớn`),
  pair("dribble", "dribble_succ", (a, b) => `${a}/${b} lần rê bóng thành công`),
  one("poss_losts", (n) => `mất bóng ${n} lần`),
  one("dispossessed", (n) => `bị cướp bóng ${n} lần`),
  one("fouls", (n) => `${n} lần phạm lỗi`),
  one("was_fouled", (n) => `bị phạm lỗi ${n} lần`),
  {
    key: "cards", ok: (r) => has(r, "yellow_cards") || has(r, "red_cards"),
    cell: (r) => {
      const y = num(r, "yellow_cards"), d = num(r, "red_cards");
      const parts = [y ? `${y} thẻ vàng` : "", d ? `${d} thẻ đỏ` : ""].filter(Boolean);
      return { text: parts.length ? parts.join(", ") : "không thẻ", nonZero: parts.length > 0 };
    },
  },
  pair("penalty", "penalty_goals", (a, b) => `ghi ${a}/${b} quả phạt đền`),
  pair("freekicks", "freekick_goals", (a, b) => `${a}/${b} quả đá phạt thành bàn`),
  one("hit_woodwork", (n) => `${n} lần trúng cột dọc`),
  one("error_lead_to_goal", (n) => `${n} sai lầm dẫn tới bàn thua`),
  one("own_goals", (n) => `${n} bàn phản lưới`),
];

/** Every catalogue cell this match has data for. */
export function statCells(raw: RawStats): (StatCell & { nonZero: boolean })[] {
  return CATALOGUE.filter((d) => d.ok(raw)).map((d) => ({ key: d.key, ...d.cell(raw) }));
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The 6 cells a question shows: random, non-zero ones first, zero ones only to fill up. */
export function pickStats(raw: RawStats, rand: () => number = Math.random): StatCell[] {
  const all = statCells(raw);
  const chosen = [...shuffle(all.filter((c) => c.nonZero), rand), ...shuffle(all.filter((c) => !c.nonZero), rand)].slice(0, 6);
  return chosen.map(({ key, text }) => ({ key, text }));
}

const tenth = (x: number) => Math.round(x * 10 + 1e-9) / 10; // + epsilon: 7.05 is 7.04999… in binary
const gap = (g: number, r: number) => Math.round(Math.abs(g - r) * 10) / 10;

/** The answer: uniscore's 2-decimal rating, half-up to 1 decimal, within the 3.0–10.0 scale. */
export const roundRating = (x: number) => Math.min(10, Math.max(3, tenth(x)));

/** A player's answer ("8,4", " 7 ", "8.45") as a rating on the scale, or null when it is not one. */
export function parseGuess(raw: string): number | null {
  const s = String(raw).trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const g = tenth(Number(s));
  return g >= 3 && g <= 10 ? g : null;
}

/** 1000 for a spot-on instant answer, nothing from 2.0 off; time left scales it like the other games. */
export function ratingScore(guess: number, rating: number, leftSec: number): number {
  const t = Math.min(30, Math.max(0, leftSec));
  return Math.round(1000 * Math.max(0, 1 - gap(guess, rating) / 2) * (0.5 + (0.5 * t) / 30));
}

export const ratingOk = (guess: number, rating: number) => gap(guess, rating) <= 0.1;

/** Everyone tied for the smallest miss; people who did not answer never count. */
export function closest(guesses: { id: string; guess: number | null }[], rating: number): string[] {
  const answered = guesses.filter((x): x is { id: string; guess: number } => x.guess != null);
  if (!answered.length) return [];
  const best = Math.min(...answered.map((x) => gap(x.guess, rating)));
  return answered.filter((x) => gap(x.guess, rating) === best).map((x) => x.id);
}
