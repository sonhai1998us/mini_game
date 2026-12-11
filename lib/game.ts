// Pure game rules shared by the daily round and live rooms (server side).
import { continent, countryVi } from "./countries";
import { imageUrl, type PlayerInfo, type Pos } from "./uniscore";

export const KEYS = ["nat", "league", "team", "pos", "age", "shirt"] as const;
export type Key = (typeof KEYS)[number];
export const DEFAULT_ORDER: Key[] = ["league", "pos", "nat", "age", "shirt", "team"];
export const TURNS = 5;
export const TURN_MS = 30_000;
export const GRACE_MS = 2_500;
const BASE = [1000, 800, 600, 400, 200];

export interface Snap {
  league: { id: string; name: string; country: string };
  team: { id: string; name: string };
  pos: Pos;
  age: number | null;
  shirt: number | null;
  nat: { id: string; name: string };
}
export type St = "hit" | "near" | "miss";
export interface Cell { k: Key; img?: string; round?: boolean; text?: string; label: string; arrow?: string; st?: St }
export interface PlayerCard { id: string; name: string; team: string; img: string }
export interface GuessRec { id: string | null; name?: string; img?: string; left: number; ok: boolean; cells?: Cell[] }

export const isKeyOrder = (o: unknown): o is Key[] =>
  Array.isArray(o) && o.length === 6 && KEYS.every((k) => o.includes(k));

export function ageOn(dob: number, at = Date.now()): number | null {
  if (!dob) return null;
  const f = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(t)).split("-").map(Number);
  const [y, m, d] = f(at);
  const [by, bm, bd] = f(dob * 1000);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export function snapOf(p: PlayerInfo, at = Date.now()): Snap {
  return {
    league: { id: p.leagueId, name: p.leagueName, country: p.leagueCountry },
    team: { id: p.teamId, name: p.teamName },
    pos: p.pos,
    age: ageOn(p.dob, at),
    shirt: p.shirt,
    nat: { id: p.natId, name: p.natName },
  };
}
export const cardOf = (p: PlayerInfo): PlayerCard => ({ id: p.id, name: p.name, team: p.teamName, img: imageUrl("player", p.id, "medium") });

const POS_SHORT: Record<string, string> = { G: "GK", D: "DF", M: "MF", F: "FW" };
const POS_VI: Record<string, string> = { G: "Thủ môn", D: "Hậu vệ", M: "Tiền vệ", F: "Tiền đạo" };

export function cell(k: Key, s: Snap): Cell {
  switch (k) {
    case "nat": return { k, img: imageUrl("country", s.nat.id), round: true, label: countryVi(s.nat.name) || "?" };
    case "league": return { k, img: imageUrl("competition", s.league.id), label: s.league.name || "?" };
    case "team": return { k, img: imageUrl("team", s.team.id), label: s.team.name || "?" };
    case "pos": return { k, text: POS_SHORT[s.pos] ?? "?", label: POS_VI[s.pos] ?? "?" };
    case "age": return { k, text: s.age == null ? "?" : String(s.age), label: s.age == null ? "?" : `${s.age} tuổi` };
    case "shirt": return { k, text: s.shirt == null ? "?" : String(s.shirt), label: s.shirt == null ? "?" : `Số ${s.shirt}` };
  }
}

export function compare(g: Snap, t: Snap): Cell[] {
  return KEYS.map((k) => {
    const c = cell(k, g);
    let st: St = "miss";
    if (k === "nat") st = g.nat.name === t.nat.name ? "hit" : continent(g.nat.name) === continent(t.nat.name) ? "near" : "miss";
    else if (k === "league") st = g.league.id === t.league.id ? "hit" : g.league.country && g.league.country === t.league.country ? "near" : "miss";
    else if (k === "team") st = g.team.id === t.team.id ? "hit" : "miss";
    else if (k === "pos") st = g.pos === t.pos ? "hit" : "miss";
    else {
      const a = g[k], b = t[k];
      if (a != null && b != null) {
        const df = b - a;
        st = df === 0 ? "hit" : Math.abs(df) <= 2 ? "near" : "miss";
        c.arrow = df > 0 ? "↑" : df < 0 ? "↓" : "";
      }
    }
    return { ...c, st };
  });
}

// Time only moves a score within its turn's 100-point band (1000–900, 800–700…), so an earlier turn always beats a later one.
export const points = (turn: number, leftSec: number) =>
  Math.round(BASE[Math.max(0, Math.min(4, turn - 1))] - 100 * (1 - Math.max(0, Math.min(30, leftSec)) / 30));

/** Clue cells in column order; null where not yet revealed. */
export function revealedClues(order: Key[], snap: Snap, count: number): (Cell | null)[] {
  const open = new Set(order.slice(0, Math.max(0, Math.min(6, count))));
  return KEYS.map((k) => (open.has(k) ? cell(k, snap) : null));
}
/** When each hidden column opens, for the "?" tooltip. */
export const revealHint = (order: Key[]) => KEYS.map((k) => order.indexOf(k)).map((i) => (i < 2 ? "Hiện khi bắt đầu" : `Mở sau lượt sai thứ ${i - 1}`));

export function guessRecord(p: PlayerInfo | null, answer: { id: string; snap: Snap }, leftSec: number): GuessRec {
  if (!p) return { id: null, left: 0, ok: false };
  const ok = p.id === answer.id;
  return { id: p.id, name: p.name, img: imageUrl("player", p.id), left: Math.round(leftSec * 10) / 10, ok, cells: ok ? KEYS.map((k) => ({ ...cell(k, answer.snap), st: "hit" as St })) : compare(snapOf(p), answer.snap) };
}
