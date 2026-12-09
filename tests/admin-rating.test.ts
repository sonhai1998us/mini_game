import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ORDER, cardOf, snapOf } from "@/lib/game";
import { MOCK_PLAYERS } from "@/lib/mockPlayers";
import { addRatingPlayer, removeRatingPlayer } from "@/lib/ratingPack";
import { store } from "@/lib/store";

const SAKA = "a8qv3rl7657pr1c", MBAPPE = "sybadnlgm0gsdt6";

test("adding a player puts it in the rating set only", async () => {
  const item = await addRatingPlayer(SAKA);
  assert.equal(item.kind, "rating");
  assert.equal(item.card.name, "Bukayo Saka");
  assert.equal(item.card.team, "Arsenal");
  assert.ok(item.card.img.startsWith("https://img.uniscore.com/"));
  assert.match(item.id, /^rt/);
  assert.deepEqual((await store().listRatingPack()).map((x) => x.playerId), [SAKA]);
  assert.equal((await store().listPack()).length, 0);
});

test("the same player twice is refused", async () => {
  await assert.rejects(addRatingPlayer(SAKA), { status: 409, message: "Bukayo Saka đã có trong bộ" });
});

test("a player without rated recent matches is refused", async () => {
  await assert.rejects(addRatingPlayer(MBAPPE), { status: 409, message: "Cầu thủ này không có trận nào có rating gần đây" });
});

test("an unknown player is refused", async () => {
  await assert.rejects(addRatingPlayer("zzzzzzzzzz"), { status: 404, message: "Không lấy được dữ liệu cầu thủ, thử lại" });
  await assert.rejects(addRatingPlayer(42), { status: 404 });
});

test("remove only touches the rating set", async () => {
  const p = MOCK_PLAYERS[1];
  await store().savePackItem({ id: "k1", playerId: p.id, order: DEFAULT_ORDER, snap: snapOf(p), answer: cardOf(p), addedAt: 1 });
  await removeRatingPlayer("k1");
  assert.equal((await store().listPack()).length, 1);
  const [saka] = await store().listRatingPack();
  await removeRatingPlayer(saka.id);
  assert.deepEqual(await store().listRatingPack(), []);
});
