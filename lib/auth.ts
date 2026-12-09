import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { store, type PlayerRec } from "./store";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const validToken = (t: string | null): t is string => !!t && /^[A-Za-z0-9-]{20,80}$/.test(t);

/** The player behind the x-player-token header (a random id the browser keeps in localStorage). */
export async function currentPlayer(req: Request): Promise<PlayerRec | null> {
  const t = req.headers.get("x-player-token");
  return validToken(t) ? store().playerByToken(hash(t)) : null;
}
export async function upsertPlayer(req: Request, nickname: string): Promise<PlayerRec | null> {
  const t = req.headers.get("x-player-token");
  if (!validToken(t)) return null;
  const s = store();
  const cur = await s.playerByToken(hash(t));
  if (cur) { await s.setNickname(cur.id, nickname); return { ...cur, nickname }; }
  return s.createPlayer(hash(t), nickname);
}
export const cleanNickname = (n: unknown) =>
  typeof n === "string" ? n.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 24) : "";

/* admin: passcode → signed cookie */
const ADMIN_COOKIE = "ctba_admin";
const secret = () => process.env.ADMIN_SECRET || process.env.ADMIN_PASSCODE || "dev-secret";
const sign = () => createHmac("sha256", secret()).update("admin:v1").digest("hex");
export function checkPasscode(p: unknown): boolean {
  const want = process.env.ADMIN_PASSCODE || "2468";
  if (typeof p !== "string") return false;
  const a = Buffer.from(hash(p)), b = Buffer.from(hash(want));
  return timingSafeEqual(a, b);
}
export async function setAdminCookie() {
  (await cookies()).set(ADMIN_COOKIE, sign(), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
}
export async function isAdmin(): Promise<boolean> {
  const v = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!v) return false;
  const a = Buffer.from(v), b = Buffer.from(sign());
  return a.length === b.length && timingSafeEqual(a, b);
}
