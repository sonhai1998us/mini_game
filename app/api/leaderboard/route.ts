import { leaderboard, resolveRound, roundView } from "@/lib/daily";
import { ok } from "@/lib/http";
import { store } from "@/lib/store";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("round");
  const round = (await resolveRound(id)) ?? (await store().listRounds(1))[0] ?? null;
  if (!round) return ok({ round: null, rows: [] });
  return ok({ round: roundView(round), rows: await leaderboard(round) });
}
