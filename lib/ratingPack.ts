// The admin's "Đoán rating" player set: add (with a check that the player has something to ask about) and remove.
import { store, type RatingPackItem } from "./store";
import { getPlayer, imageUrl, recentMatches } from "./uniscore";

/** An admin mistake with the HTTP status the route answers with. */
export class PackError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function addRatingPlayer(playerId: unknown): Promise<RatingPackItem> {
  const p = typeof playerId === "string" ? await getPlayer(playerId) : null;
  if (!p) throw new PackError(404, "Không lấy được dữ liệu cầu thủ, thử lại");
  if ((await store().listRatingPack()).some((x) => x.playerId === p.id)) throw new PackError(409, `${p.name} đã có trong bộ`);
  if (!(await recentMatches(p.id)).some((m) => m.finished && m.rating != null && !m.bench)) throw new PackError(409, "Cầu thủ này không có trận nào có rating gần đây");
  const now = Date.now();
  const item: RatingPackItem = {
    id: "rt" + now.toString(36) + Math.random().toString(36).slice(2, 6), kind: "rating", playerId: p.id,
    card: { id: p.id, name: p.name, team: p.teamName, img: imageUrl("player", p.id) }, addedAt: now,
  };
  await store().savePackItem(item);
  return item;
}

/** Deletes a rating-set entry; ids from the "Đoán cầu thủ" set are left alone. */
export async function removeRatingPlayer(id: unknown): Promise<void> {
  if (typeof id === "string" && (await store().listRatingPack()).some((x) => x.id === id)) await store().deletePackItem(id);
}
