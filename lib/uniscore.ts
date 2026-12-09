// Uniscore API client (server only). Falls back to the built-in sample players when UNISCORE_MOCK=1.
import { MOCK_CLUBS } from "./mockClubs";
import { MOCK_PLAYERS } from "./mockPlayers";
import { MOCK_RATING } from "./mockRating";
import type { RawStats } from "./rating";

export type Pos = "G" | "D" | "M" | "F" | "";

export interface PlayerInfo {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  leagueId: string;
  leagueName: string;
  leagueCountry: string;
  pos: Pos;
  natId: string;
  natName: string;
  dob: number; // unix seconds
  shirt: number | null;
  fans?: number;
}

export interface SearchHit {
  id: string;
  name: string;
  teamName: string;
  teamImg: string;
  natName: string;
  img: string;
  fans: number;
}

const API = process.env.UNISCORE_API || "https://api.uni-score.com/api/v2";
const MOCK = process.env.UNISCORE_MOCK === "1";

// uniscore.com serves images under an encoded id (same scheme as its web app: shift each char by a repeating key).
const KEY = [3, 1, 5, 9, 6, 2, 4, 7, 8, 0];
export function encodeId(id: string): string {
  let out = "";
  for (let n = 0; n < id.length; n++) {
    const ch = id[n];
    const digit = ch >= "0" && ch <= "9";
    const [min, max] = digit ? [48, 57] : [97, 122];
    const o = ch.charCodeAt(0) - KEY[n % KEY.length];
    out += o >= min ? String.fromCharCode(o) : String.fromCharCode(max - Math.abs(min - o) + 1);
  }
  return out;
}
type Kind = "player" | "team" | "country" | "competition";
export const imageUrl = (kind: Kind, id: string, size: "small" | "medium" = "small") =>
  id ? `https://img.uniscore.com/football/${kind}/${encodeId(id)}/image/${size}/dark` : "";

async function get<T>(path: string, revalidate: number): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`${API}/${path}${path.includes("?") ? "&" : "?"}language=en`, {
      signal: ctrl.signal,
      headers: { accept: "application/json", origin: "https://uniscore.com", referer: "https://uniscore.com/" },
      next: { revalidate },
    });
    if (!r.ok) throw new Error(`uniscore ${r.status} ${path}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

const POS = new Set(["G", "D", "M", "F"]);
const cache = new Map<string, { at: number; p: PlayerInfo }>();

export async function getPlayer(id: string): Promise<PlayerInfo | null> {
  if (!/^[a-z0-9]{6,24}$/.test(id)) return null;
  if (MOCK) return MOCK_PLAYERS.find((p) => p.id === id) ?? null;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.p;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j = await get<any>(`football/player/${id}`, 3600).catch(() => null);
  const p = j?.data?.player;
  if (!p?.id) return null;
  const ut = p.team?.tournament?.uniqueTournament ?? p.team?.primaryUniqueTournament ?? {};
  const info: PlayerInfo = {
    id: p.id,
    name: p.name,
    teamId: p.team?.id ?? "",
    teamName: p.team?.name ?? "",
    leagueId: ut.id ?? "",
    leagueName: ut.name ?? p.team?.tournament?.name ?? "",
    leagueCountry: ut.category?.name ?? p.team?.tournament?.category?.name ?? "",
    pos: POS.has(p.position) ? p.position : "",
    natId: p.nationality?.id ?? "",
    natName: p.nationality?.name ?? "",
    dob: Number(p.dateOfBirthTimestamp) || 0,
    shirt: typeof p.shirtNumber === "number" ? p.shirtNumber : null,
  };
  cache.set(id, { at: Date.now(), p: info });
  return info;
}

export async function searchPlayers(q: string): Promise<SearchHit[]> {
  const query = q.trim().slice(0, 40);
  if (query.length < 2) return [];
  if (MOCK) {
    const n = norm(query);
    return MOCK_PLAYERS.filter((p) => norm(p.name).includes(n)).slice(0, 8).map(toHit);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j = await get<any>(`search/all?q=${encodeURIComponent(query)}&page=1&sport=football&lang=VN`, 600).catch(() => null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res: any[] = (j?.results ?? []).filter((r: any) => r.type === "player" && r.entity?.id);
  res.sort((a, b) => (b.entity.user_count ?? 0) - (a.entity.user_count ?? 0));
  return res.slice(0, 8).map((r) => {
    const e = r.entity;
    return {
      id: e.id,
      name: e.name,
      teamName: e.team?.name ?? "",
      teamImg: imageUrl("team", e.team?.id ?? ""),
      natName: e.country?.name ?? "",
      img: imageUrl("player", e.id),
      fans: e.user_count ?? 0,
    };
  });
}

const toHit = (p: PlayerInfo): SearchHit => ({
  id: p.id, name: p.name, teamName: p.teamName, teamImg: imageUrl("team", p.teamId), natName: p.natName,
  img: imageUrl("player", p.id), fans: p.fans ?? 0,
});
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

// Well-known players used for the admin's "Ngẫu nhiên" on the open round.
export const POPULAR_IDS = MOCK_PLAYERS.filter((p) => (p.fans ?? 0) >= 100000).map((p) => p.id);

// Big clubs whose squads feed "Thêm ngẫu nhiên" for the room puzzle set (uniscore team ids).
export const BIG_CLUBS: [string, string][] = [
  ["c467w80old4rt8p", "Arsenal"], ["s5ofw4kol50n5ek", "Man City"], ["jqcfxzpoe8jsdt6", "Liverpool"], ["m2q3xlroxdan2ed", "Chelsea"],
  ["o014smco78js6pk", "Man Utd"], ["o014smco70js6pk", "Tottenham"], ["1z88sr5o6dsntsd", "Newcastle"], ["m2q3xlro86rn2ed", "Aston Villa"],
  ["h5bhxp8o914r35v", "Real Madrid"], ["h5bhxp8o920r35v", "Barcelona"], ["2wogs0kowdms1xj", "Atl. Madrid"],
  ["bm0nxitory5s3t6", "Bayern"], ["7au4xbkom4qr31c", "Dortmund"], ["7au4xbkomwqr31c", "Leverkusen"],
  ["2es0s3kohl5ntnv", "Inter"], ["bm0nxito43hs3t6", "Milan"], ["h5bhxp8ov4gr35v", "Juventus"], ["7au4xbkoddrr31c", "Napoli"],
  ["jy2us9toml0n7fj", "Roma"], ["jy2us9togw9n7fj", "Atalanta"], ["nkb1x23od47se70", "PSG"], ["nkb1x23ogl4se70", "Marseille"],
  ["c9dxsq8oryrr5s2", "Benfica"], ["jqcfxzpoel7sdt6", "Porto"], ["no03wnpogygrah5", "Sporting"], ["neo1xasoe6zr6iv", "Al-Hilal"],
];

// "Đoán CLB" pool: the big clubs without Portugal and Saudi Arabia.
const NOT_IN_CLUB_GAME = new Set(["Benfica", "Porto", "Sporting", "Al-Hilal"]);
export const CLUB_IDS: [string, string][] = BIG_CLUBS.filter(([, name]) => !NOT_IN_CLUB_GAME.has(name));

export interface ClubInfo {
  id: string; name: string; founded: number | null; capacity: number | null; trophies: number | null;
  coachNatId: string; coachNat: string; leagueId: string; leagueName: string; city: string;
}
const num = (x: unknown) => (typeof x === "number" && x > 0 ? x : null);

/** Club facts used as "Đoán CLB" clues. */
export async function getClub(teamId: string): Promise<ClubInfo | null> {
  if (MOCK) return MOCK_CLUBS.find((c) => c.id === teamId) ?? null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = (await get<any>(`football/team/${teamId}`, 6 * 3600).catch(() => null))?.data?.team;
  if (!t?.id) return null;
  const ut = t.tournament?.uniqueTournament ?? {};
  return {
    id: t.id, name: t.name ?? "", founded: num(t.foundationDate), capacity: num(t.venue?.stadium?.capacity), trophies: num(t.generalInformation?.totalTrophies),
    coachNatId: t.manager?.country_id ?? "", coachNat: t.manager?.nationality ?? "", leagueId: ut.id ?? "", leagueName: ut.name ?? "", city: t.venue?.city?.name ?? "",
  };
}

/** Squad of a club: ids with market value, so random picks lean to players people know. */
export async function squad(teamId: string): Promise<{ id: string; name: string; value: number }[]> {
  if (MOCK) return MOCK_PLAYERS.filter((p) => p.teamId === teamId).map((p) => ({ id: p.id, name: p.name, value: (p.fans ?? 0) * 100 }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j = await get<any>(`football/team/${teamId}/players`, 6 * 3600).catch(() => null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (j?.data?.players ?? []).map((x: any) => x.player).filter((p: any) => p?.id).map((p: any) => ({ id: p.id, name: p.name, value: Number(p.marketValue) || 0 }));
}

/** Pick `n` well-valued players from random big clubs, skipping ids in `exclude`. */
export async function randomFromClubs(n: number, exclude: Set<string>): Promise<string[]> {
  const clubs = MOCK ? [...new Set(MOCK_PLAYERS.map((p) => p.teamId))].map((id) => [id, ""] as [string, string]) : [...BIG_CLUBS];
  const picked: string[] = [];
  for (let tries = 0; picked.length < n && tries < n * 4; tries++) {
    const [teamId] = clubs[Math.floor(Math.random() * clubs.length)];
    const list = (await squad(teamId)).filter((p) => !exclude.has(p.id) && !picked.includes(p.id));
    const good = list.filter((p) => p.value >= 20_000_000);
    const pool = good.length ? good : list;
    if (pool.length) picked.push(pool[Math.floor(Math.random() * pool.length)].id);
  }
  return picked;
}

/* ---------- "Đoán rating": a player's recent matches and their stats in one match ---------- */
export interface RatedMatch {
  id: string; tournament: string; home: { id: string; name: string }; away: { id: string; name: string };
  homeScore: number; awayScore: number; at: number; /** unix seconds */
  teamId: string; /** the side the player played for */ rating: number | null; bench: boolean; finished: boolean;
}
export interface HeatPoint { x: number; y: number }
export interface Shot { x: number; y: number; type: string; xg: number | null; minute: number }

const okId = (...ids: string[]) => ids.every((id) => /^[a-z0-9]{6,24}$/.test(id));

/** The side a player played for: uniscore's playedForTeamMap holds the team id encoded (as in image URLs). "" when it matches neither. */
export function sideOf(raw: string, home: { id: string }, away: { id: string }): string {
  return [home.id, away.id].find((id) => id && (id === raw || encodeId(id) === raw)) ?? "";
}

/** About 30 latest matches, with the list's 1-decimal rating per match (null when uniscore has none). */
export async function recentMatches(playerId: string): Promise<RatedMatch[]> {
  if (!okId(playerId)) return [];
  if (MOCK) return structuredClone(MOCK_RATING[playerId]?.matches ?? []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (await get<any>(`football/player/${playerId}/events/last/0`, 3600).catch(() => null))?.data;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (d?.events ?? []).filter((e: any) => e?.id).map((e: any): RatedMatch => {
    const r = Number(d.statisticsMap?.[e.id]?.rating);
    const home = { id: e.homeTeam?.id ?? "", name: e.homeTeam?.name ?? "" }, away = { id: e.awayTeam?.id ?? "", name: e.awayTeam?.name ?? "" };
    return {
      id: e.id, tournament: e.tournament?.name ?? "",
      home, away,
      homeScore: Number(e.homeScore?.display) || 0, awayScore: Number(e.awayScore?.display) || 0, at: Number(e.startTimestamp) || 0,
      teamId: sideOf(String(d.playedForTeamMap?.[e.id] ?? ""), home, away), rating: r > 0 ? r : null, bench: !!d.onBenchMap?.[e.id], finished: e.status?.type === "finished",
    };
  });
}

/** Every stat of a player in a match (uniscore's groups flattened), including the 2-decimal rating; null when unavailable. */
export async function matchStats(eventId: string, playerId: string): Promise<RawStats | null> {
  if (!okId(eventId, playerId)) return null;
  if (MOCK) return structuredClone(MOCK_RATING[playerId]?.stats[eventId] ?? null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const st = (await get<any>(`football/event/${eventId}/player/${playerId}/statistics/arrangement`, 3600).catch(() => null))?.data?.statistics;
  if (!st || typeof st !== "object") return null;
  const flat: RawStats = {};
  for (const g of Object.values(st)) if (g && typeof g === "object") for (const [k, v] of Object.entries(g)) if (typeof v === "number" || typeof v === "string") flat[k] = v;
  return Object.keys(flat).length ? flat : null;
}

export async function heatmap(eventId: string, playerId: string): Promise<HeatPoint[]> {
  if (!okId(eventId, playerId)) return [];
  if (MOCK) return structuredClone(MOCK_RATING[playerId]?.heat[eventId] ?? []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pts: any[] = (await get<any>(`football/event/${eventId}/player/${playerId}/heatmap`, 3600).catch(() => null))?.data?.heatmap ?? [];
  return pts.filter((p) => typeof p?.x === "number" && typeof p?.y === "number").map((p) => ({ x: p.x, y: p.y }));
}

export async function shotmap(eventId: string, playerId: string): Promise<Shot[]> {
  if (!okId(eventId, playerId)) return [];
  if (MOCK) return structuredClone(MOCK_RATING[playerId]?.shots[eventId] ?? []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const xs: any[] = (await get<any>(`football/event/${eventId}/player/${playerId}/shotmap`, 3600).catch(() => null))?.data?.shotmap ?? [];
  return xs.filter((s) => typeof s?.playerCoordinates?.x === "number").map((s) => ({
    x: s.playerCoordinates.x, y: s.playerCoordinates.y, type: String(s.shotType ?? ""), xg: s.xg == null || s.xg === "" ? null : Number(s.xg), minute: Number(s.time) || 0,
  }));
}
