import { currentPlayer } from "@/lib/auth";
import { body, fail, ok } from "@/lib/http";
import { guessInRoom, joinRoom, leaveRoom, readRoom, roomView, skipTurn, startGame, validCode } from "@/lib/rooms";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { code } = await params;
  if (!validCode(code)) return fail(404, "Phòng không tồn tại");
  const [room, player] = await Promise.all([readRoom(code), currentPlayer(req)]);
  return room ? ok({ room: await roomView(room, player) }) : fail(404, "Phòng không tồn tại");
}

export async function POST(req: Request, { params }: Ctx) {
  const { code } = await params;
  if (!validCode(code)) return fail(404, "Phòng không tồn tại");
  const player = await currentPlayer(req);
  if (!player) return fail(401, "Hãy đặt tên trước khi chơi");
  const b = await body<{ action: string; game: number; turn: number; answer?: string | null; guessId?: string | null }>(req);
  const answer = b.answer ?? b.guessId; // guessId: pages loaded before the games update
  try {
    const r =
      b.action === "join" ? await joinRoom(code, player)
      : b.action === "leave" ? await leaveRoom(code, player)
      : b.action === "start" ? await startGame(code, player)
      : b.action === "skip" ? await skipTurn(code, player, Number(b.game), Number(b.turn))
      : b.action === "guess" ? await guessInRoom(code, player, Number(b.game), Number(b.turn), typeof answer === "string" ? answer : null)
      : null;
    if (!r) return fail(400, "Thao tác không hợp lệ");
    return ok({ room: await roomView(r, player) });
  } catch (e) { return fail(409, (e as Error).message); }
}
