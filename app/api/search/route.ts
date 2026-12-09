import { fail, ok } from "@/lib/http";
import { searchPlayers } from "@/lib/uniscore";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  try { return ok({ results: await searchPlayers(q) }); }
  catch { return fail(502, "Không tìm được, thử lại"); }
}
