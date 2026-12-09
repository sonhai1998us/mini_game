import { currentPlayer } from "@/lib/auth";
import { dailyView, guessPlay, resolveRound } from "@/lib/daily";
import { body, fail, ok } from "@/lib/http";
import { ping } from "@/lib/realtime";

export async function POST(req: Request) {
  const { roundId, turn, guessId } = await body<{ roundId: string; turn: number; guessId: string | null }>(req);
  const player = await currentPlayer(req);
  if (!player) return fail(401, "Hãy đặt tên trước khi chơi");
  const round = typeof roundId === "string" ? await resolveRound(roundId) : null;
  if (!round) return fail(404, "Không có đề này");
  try { await guessPlay(round, player, Number(turn), typeof guessId === "string" ? guessId : null); }
  catch (e) { return fail(409, (e as Error).message); }
  const view = await dailyView(round, player);
  if (view.play && view.play.status !== "playing" && !round.preview) void ping("game", { leaderboard: round.id });
  return ok(view);
}
