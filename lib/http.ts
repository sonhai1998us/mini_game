import { NextResponse } from "next/server";
export const ok = (data: unknown) => NextResponse.json(data, { headers: { "cache-control": "no-store" } });
export const fail = (status: number, message: string) => NextResponse.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
export async function body<T = Record<string, unknown>>(req: Request): Promise<Partial<T>> {
  try { const j = await req.json(); return j && typeof j === "object" ? (j as Partial<T>) : {}; } catch { return {}; }
}
