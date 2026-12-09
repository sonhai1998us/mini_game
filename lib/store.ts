// Persistence: Supabase (Postgres) when configured, otherwise an in-memory store for local dev.
// Every table is private (RLS on, no policies): only the server, with the service role key, reads or writes.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { GuessRec, Key, PlayerCard, Snap } from "./game";
import type { Program } from "./program";

export interface PlayerRec { id: string; nickname: string }
export interface RoundRec {
  id: string; n: number; playerId: string; order: Key[]; snap: Snap; answer: PlayerCard;
  startedAt: number; endedAt: number | null; preview?: boolean;
}
export interface PlayRec {
  roundId: string; playerId: string; status: "playing" | "won" | "lost"; turn: number; deadline: number;
  guesses: GuessRec[]; score: number; startedAt: number; finishedAt?: number;
}
export interface PackItem { id: string; playerId: string; order: Key[]; snap: Snap; answer: PlayerCard; addedAt: number }
/** A player in the "Đoán rating" set; lives in room_pack next to PackItem rows, told apart by `kind` (PackItem has none). */
export interface RatingPackItem { id: string; kind: "rating"; playerId: string; card: PlayerCard; addedAt: number }
export interface RoomRes { guesses: GuessRec[]; score: number; done: boolean }
export interface RoomRec {
  code: string; hostId: string; hostName: string; used: string[]; phase: "lobby" | "turn" | "end" | "closed"; game: number; turn: number; deadline: number;
  members: PlayerRec[]; res: Record<string, RoomRes>;
  /** Current question: game kind, its key in `used`, and the game's own secret data. */
  secret: { kind: string; key: string; data: unknown } | null;
  /** Program snapshot taken when the session started, the 0-based question index in it, and session totals per player. */
  program: Program | null; step: number; total: Record<string, number>;
  /** Uniscore player ids that appeared in this session, so no game re-uses one another game already showed. */
  shown: string[];
  version: number; createdAt: number; updatedAt: number;
}

export interface Store {
  playerByToken(hash: string): Promise<PlayerRec | null>;
  createPlayer(hash: string, nickname: string): Promise<PlayerRec>;
  setNickname(id: string, nickname: string): Promise<void>;
  nicknames(ids: string[]): Promise<Record<string, string>>;
  currentRound(): Promise<RoundRec | null>;
  getRound(id: string): Promise<RoundRec | null>;
  listRounds(limit: number): Promise<RoundRec[]>;
  countRounds(): Promise<number>;
  saveRound(r: RoundRec): Promise<void>;
  getPlay(roundId: string, playerId: string): Promise<PlayRec | null>;
  savePlay(p: PlayRec): Promise<void>;
  listPlays(roundId: string): Promise<PlayRec[]>;
  getRoom(code: string): Promise<RoomRec | null>;
  insertRoom(r: RoomRec): Promise<boolean>;
  /** Writes only if the stored version still equals r.version - 1 (optimistic lock). */
  updateRoom(r: RoomRec): Promise<boolean>;
  openRooms(): Promise<RoomRec[]>;
  /** The "Đoán cầu thủ" set only. */
  listPack(): Promise<PackItem[]>;
  listRatingPack(): Promise<RatingPackItem[]>;
  savePackItem(p: PackItem | RatingPackItem): Promise<void>;
  deletePackItem(id: string): Promise<void>;
  getProgram(): Promise<Program | null>;
  saveProgram(p: Program): Promise<void>;
}

/* ---------------- in-memory (dev) ---------------- */
class MemoryStore implements Store {
  players = new Map<string, PlayerRec & { hash: string }>();
  rounds = new Map<string, RoundRec>();
  plays = new Map<string, PlayRec>();
  rooms = new Map<string, RoomRec>();
  async playerByToken(hash: string) { for (const p of this.players.values()) if (p.hash === hash) return { id: p.id, nickname: p.nickname }; return null; }
  async createPlayer(hash: string, nickname: string) { const p = { id: crypto.randomUUID(), nickname, hash }; this.players.set(p.id, p); return { id: p.id, nickname }; }
  async setNickname(id: string, nickname: string) { const p = this.players.get(id); if (p) p.nickname = nickname; }
  async nicknames(ids: string[]) { const o: Record<string, string> = {}; for (const id of ids) { const p = this.players.get(id); if (p) o[id] = p.nickname; } return o; }
  async currentRound() { return [...this.rounds.values()].filter((r) => !r.preview && !r.endedAt).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null; }
  async getRound(id: string) { return this.rounds.get(id) ?? null; }
  async listRounds(limit: number) { return [...this.rounds.values()].filter((r) => !r.preview).sort((a, b) => b.startedAt - a.startedAt).slice(0, limit); }
  async countRounds() { return [...this.rounds.values()].filter((r) => !r.preview).length; }
  async saveRound(r: RoundRec) { this.rounds.set(r.id, structuredClone(r)); }
  async getPlay(rid: string, pid: string) { const p = this.plays.get(rid + "/" + pid); return p ? structuredClone(p) : null; }
  async savePlay(p: PlayRec) { this.plays.set(p.roundId + "/" + p.playerId, structuredClone(p)); }
  async listPlays(rid: string) { return [...this.plays.values()].filter((p) => p.roundId === rid).map((p) => structuredClone(p)); }
  async getRoom(code: string) { const r = this.rooms.get(code); return r ? structuredClone(r) : null; }
  async insertRoom(r: RoomRec) { if (this.rooms.has(r.code)) return false; this.rooms.set(r.code, structuredClone(r)); return true; }
  async updateRoom(r: RoomRec) { const cur = this.rooms.get(r.code); if (!cur || cur.version !== r.version - 1) return false; this.rooms.set(r.code, structuredClone(r)); return true; }
  async openRooms() { return [...this.rooms.values()].filter((r) => r.phase !== "closed" && Date.now() - r.updatedAt < 45 * 60_000).map((r) => structuredClone(r)); }
  pack = new Map<string, PackItem | RatingPackItem>();
  private sorted() { return [...this.pack.values()].sort((a, b) => b.addedAt - a.addedAt).map((p) => structuredClone(p)); }
  async listPack() { return this.sorted().filter((p): p is PackItem => !("kind" in p)); }
  async listRatingPack() { return this.sorted().filter((p): p is RatingPackItem => "kind" in p && p.kind === "rating"); }
  async savePackItem(p: PackItem | RatingPackItem) { this.pack.set(p.id, structuredClone(p)); }
  async deletePackItem(id: string) { this.pack.delete(id); }
  program: Program | null = null;
  async getProgram() { return this.program ? structuredClone(this.program) : null; }
  async saveProgram(p: Program) { this.program = structuredClone(p); }
}

/* ---------------- Supabase ---------------- */
export class SupabaseStore implements Store {
  constructor(private db: SupabaseClient) {}
  private async one<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
    const { data, error } = await q; if (error) throw error; return (data as T) ?? null;
  }
  async playerByToken(hash: string) {
    return this.one<PlayerRec>(this.db.from("players").select("id,nickname").eq("token_hash", hash).maybeSingle());
  }
  async createPlayer(hash: string, nickname: string) {
    const r = await this.one<PlayerRec>(this.db.from("players").insert({ token_hash: hash, nickname }).select("id,nickname").single());
    return r!;
  }
  async setNickname(id: string, nickname: string) { const { error } = await this.db.from("players").update({ nickname }).eq("id", id); if (error) throw error; }
  async nicknames(ids: string[]) {
    if (!ids.length) return {};
    const rows = (await this.one<PlayerRec[]>(this.db.from("players").select("id,nickname").in("id", ids))) ?? [];
    return Object.fromEntries(rows.map((r) => [r.id, r.nickname]));
  }
  async currentRound() {
    const r = await this.one<{ data: RoundRec }>(this.db.from("rounds").select("data").eq("preview", false).is("ended_at", null).order("started_at", { ascending: false }).limit(1).maybeSingle());
    return r?.data ?? null;
  }
  async getRound(id: string) { return (await this.one<{ data: RoundRec }>(this.db.from("rounds").select("data").eq("id", id).maybeSingle()))?.data ?? null; }
  async listRounds(limit: number) {
    const rows = (await this.one<{ data: RoundRec }[]>(this.db.from("rounds").select("data").eq("preview", false).order("started_at", { ascending: false }).limit(limit))) ?? [];
    return rows.map((r) => r.data);
  }
  async countRounds() { const { count, error } = await this.db.from("rounds").select("id", { count: "exact", head: true }).eq("preview", false); if (error) throw error; return count ?? 0; }
  async saveRound(r: RoundRec) {
    const { error } = await this.db.from("rounds").upsert({ id: r.id, n: r.n, preview: !!r.preview, started_at: new Date(r.startedAt).toISOString(), ended_at: r.endedAt ? new Date(r.endedAt).toISOString() : null, data: r });
    if (error) throw error;
  }
  async getPlay(rid: string, pid: string) { return (await this.one<{ data: PlayRec }>(this.db.from("plays").select("data").eq("round_id", rid).eq("player_id", pid).maybeSingle()))?.data ?? null; }
  async savePlay(p: PlayRec) {
    const { error } = await this.db.from("plays").upsert({ round_id: p.roundId, player_id: p.playerId, status: p.status, score: p.score, updated_at: new Date().toISOString(), data: p });
    if (error) throw error;
  }
  async listPlays(rid: string) { return ((await this.one<{ data: PlayRec }[]>(this.db.from("plays").select("data").eq("round_id", rid))) ?? []).map((r) => r.data); }
  async getRoom(code: string) { return (await this.one<{ data: RoomRec }>(this.db.from("rooms").select("data").eq("code", code).maybeSingle()))?.data ?? null; }
  async insertRoom(r: RoomRec) {
    const { error } = await this.db.from("rooms").insert({ code: r.code, phase: r.phase, version: r.version, updated_at: new Date(r.updatedAt).toISOString(), data: r });
    return !error;
  }
  async updateRoom(r: RoomRec) {
    const { data, error } = await this.db.from("rooms")
      .update({ phase: r.phase, version: r.version, updated_at: new Date(r.updatedAt).toISOString(), data: r })
      .eq("code", r.code).eq("version", r.version - 1).select("code");
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  }
  async openRooms() {
    const since = new Date(Date.now() - 45 * 60_000).toISOString();
    const rows = (await this.one<{ data: RoomRec }[]>(this.db.from("rooms").select("data").neq("phase", "closed").gte("updated_at", since).order("updated_at", { ascending: false }).limit(30))) ?? [];
    return rows.map((r) => r.data);
  }
  // Filter by kind in the query so one set never eats the other's share of the row limit.
  async listPack() { return ((await this.one<{ data: PackItem }[]>(this.db.from("room_pack").select("data").is("data->>kind", null).order("created_at", { ascending: false }).limit(500))) ?? []).map((r) => r.data); }
  async listRatingPack() { return ((await this.one<{ data: RatingPackItem }[]>(this.db.from("room_pack").select("data").eq("data->>kind", "rating").order("created_at", { ascending: false }).limit(500))) ?? []).map((r) => r.data); }
  async savePackItem(p: PackItem | RatingPackItem) { const { error } = await this.db.from("room_pack").upsert({ id: p.id, created_at: new Date(p.addedAt).toISOString(), data: p }); if (error) throw error; }
  async deletePackItem(id: string) { const { error } = await this.db.from("room_pack").delete().eq("id", id); if (error) throw error; }
  async getProgram() {
    const { data, error } = await this.db.from("room_program").select("data").eq("id", "main").maybeSingle();
    // Table not created yet (schema.sql not re-run): behave as "no program" so the admin tab and rooms keep working.
    if (error && ["PGRST205", "42P01"].includes((error as { code?: string }).code ?? "")) return null;
    if (error) throw error;
    return (data as { data: Program } | null)?.data ?? null;
  }
  async saveProgram(p: Program) { const { error } = await this.db.from("room_program").upsert({ id: "main", data: p }); if (error) throw error; }
}

const g = globalThis as unknown as { __ctbaStore?: Store };
export function store(): Store {
  if (!g.__ctbaStore) {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    g.__ctbaStore = url && key ? new SupabaseStore(createClient(url, key, { auth: { persistSession: false } })) : new MemoryStore();
  }
  return g.__ctbaStore;
}
export const usingMemoryStore = () => !(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
