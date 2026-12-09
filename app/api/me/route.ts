import { cleanNickname, currentPlayer, upsertPlayer } from "@/lib/auth";
import { body, fail, ok } from "@/lib/http";

export async function GET(req: Request) {
  return ok({ player: await currentPlayer(req) });
}
export async function POST(req: Request) {
  const { nickname } = await body<{ nickname: string }>(req);
  const n = cleanNickname(nickname);
  if (n.length < 2) return fail(400, "Tên cần ít nhất 2 ký tự");
  const p = await upsertPlayer(req, n);
  return p ? ok({ player: p }) : fail(400, "Thiếu mã người chơi");
}
