import { currentPlayer } from "@/lib/auth";
import { dailyView, resolveRound, startPlay } from "@/lib/daily";
import { body, fail, ok } from "@/lib/http";

export async function POST(req: Request) {
  const { roundId } = await body<{ roundId: string }>(req);
  const player = await currentPlayer(req);
  if (!player) return fail(401, "Hãy đặt tên trước khi chơi");
  const round = typeof roundId === "string" ? await resolveRound(roundId) : null;
  if (!round) return fail(404, "Không có đề này");
  try { await startPlay(round, player); } catch (e) { return fail(409, (e as Error).message); }
  return ok(await dailyView(round, player));
}
