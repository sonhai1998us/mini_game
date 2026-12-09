import { ok } from "@/lib/http";
import { usingMemoryStore } from "@/lib/store";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return ok({ realtime: url && key ? { url, key } : null, memoryStore: usingMemoryStore(), mock: process.env.UNISCORE_MOCK === "1" });
}
