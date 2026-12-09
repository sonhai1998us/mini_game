import { currentPlayer } from "@/lib/auth";
import { dailyView, resolveRound } from "@/lib/daily";
import { ok } from "@/lib/http";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  const [round, player] = await Promise.all([resolveRound(id), currentPlayer(req)]);
  return ok(await dailyView(round, player));
}
