"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const TOKEN_KEY = "ctba:token";
export function token(): string {
  try {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t) { t = crypto.randomUUID() + "-" + crypto.randomUUID(); localStorage.setItem(TOKEN_KEY, t); }
    return t;
  } catch { return (globalThis as { __t?: string }).__t ??= crypto.randomUUID() + "-" + crypto.randomUUID(); }
}

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

let offset = 0; // server clock − local clock
export const serverNow = () => Date.now() + offset;
export function noteServerTime(t: unknown) { if (typeof t === "number") offset = t - Date.now(); }

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, {
      method: init?.method ?? (init?.body ? "POST" : "GET"),
      headers: { "content-type": "application/json", "x-player-token": token() },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch { throw new ApiError(0, "Mất kết nối mạng, thử lại"); } // network down/changed: status 0, never reached the server
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (j as { error?: string }).error || "Có lỗi, thử lại");
  const sn = (j as { serverNow?: number }).serverNow ?? (j as { room?: { serverNow?: number } }).room?.serverNow;
  noteServerTime(sn);
  return j as T;
}

let sb: SupabaseClient | null = null;
export function initRealtime(cfg: { url: string; key: string } | null) {
  if (cfg && !sb) sb = createClient(cfg.url, cfg.key, { auth: { persistSession: false } });
}
/** Subscribe to server pings on a topic. Returns an unsubscribe function. */
export function listen(topic: string, fn: () => void): () => void {
  if (!sb) return () => {};
  const ch = sb.channel(topic).on("broadcast", { event: "sync" }, () => fn()).subscribe();
  return () => { void sb?.removeChannel(ch); };
}

export function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.getElementById("fx") as HTMLCanvasElement | null;
  const x = c?.getContext("2d");
  if (!c || !x) return;
  const W = (c.width = innerWidth), H = (c.height = innerHeight);
  const col = ["#34d37a", "#ffac00", "#5662e9", "#ffffff", "#ff4e4e"];
  const ps = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * 0.3, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 13 - 4, s: Math.random() * 7 + 4, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: col[(Math.random() * 5) | 0] }));
  const t0 = performance.now();
  const f = (t: number) => {
    x.clearRect(0, 0, W, H);
    for (const p of ps) { p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); }
    if (t - t0 < 2600) requestAnimationFrame(f); else x.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(f);
}
export const vibrate = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* not supported */ } };
