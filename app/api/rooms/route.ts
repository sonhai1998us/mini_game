import { currentPlayer } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { createRoom, openRoomsList, roomView } from "@/lib/rooms";

export async function GET() {
  return ok({ rooms: await openRoomsList() });
}
export async function POST(req: Request) {
  const player = await currentPlayer(req);
  if (!player) return fail(401, "Hãy đặt tên trước khi chơi");
  try { const r = await createRoom(player); return ok({ room: await roomView(r, player) }); }
  catch (e) { return fail(500, (e as Error).message); }
}
