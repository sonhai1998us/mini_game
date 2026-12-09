// Uniscore API client (server only). Falls back to the built-in sample players when UNISCORE_MOCK=1.
import { MOCK_PLAYERS } from "./mockPlayers";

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

// Well-known players used for "Ngẫu nhiên" and for live rooms.
export const POPULAR_IDS = MOCK_PLAYERS.filter((p) => (p.fans ?? 0) >= 100000).map((p) => p.id);
