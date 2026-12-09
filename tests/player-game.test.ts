import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ORDER, KEYS, cardOf, revealHint, revealedClues, snapOf } from "@/lib/game";
import { playerGame, type PlayerSecret } from "@/lib/games/player";
import { MOCK_PLAYERS } from "@/lib/mockPlayers";
import { store } from "@/lib/store";

const [p1, p2] = MOCK_PLAYERS;
const secretOf = (p = p1): PlayerSecret => ({ playerId: p.id, order: DEFAULT_ORDER, snap: snapOf(p), answer: cardOf(p) });
const seed = async (id: string, p = p1) => store().savePackItem({ id, playerId: p.id, order: DEFAULT_ORDER, snap: snapOf(p), answer: cardOf(p), addedAt: Date.now() });

test("pick returns null on empty pack", async () => {
  assert.equal(await playerGame.pick(new Set()), null);
});

test("pick prefers unused", async () => {
  await seed("a", p1); await seed("b", p2);
  for (let i = 0; i < 10; i++) assert.equal((await playerGame.pick(new Set(["player:a"])))?.key, "player:b");
});

test("pick falls back to full pack", async () => {
  const got = await playerGame.pick(new Set(["player:a", "player:b"]));
  assert.ok(got && ["player:a", "player:b"].includes(got.key));
  assert.equal(typeof (got.secret as PlayerSecret).playerId, "string");
});

test("pick skips players already shown this session (by any game)", async () => {
  // pack from the tests above: a = p1, b = p2
  for (let i = 0; i < 10; i++) assert.equal((await playerGame.pick(new Set(), new Set([p1.id])))?.key, "player:b");
  // used beats nothing: an unused-but-shown player loses to a used-but-not-shown one
  for (let i = 0; i < 10; i++) assert.equal((await playerGame.pick(new Set(["player:b"]), new Set([p1.id])))?.key, "player:b");
  assert.ok(await playerGame.pick(new Set(), new Set([p1.id, p2.id]))); // everyone shown: still a question
});

test("subject is the uniscore player id", () => assert.equal(playerGame.subject?.(secretOf(p2)), p2.id));

test("clues and hints match the existing rules", () => {
  const s = secretOf();
  assert.deepEqual(playerGame.clues(s, 2), revealedClues(s.order, s.snap, 2));
  assert.deepEqual(playerGame.hints(s), revealHint(s.order));
});

test("check right answer", async () => {
  const r = await playerGame.check(secretOf(), p1.id, 1, 30);
  assert.equal(r.done, true); assert.equal(r.score, 1000); assert.equal(r.rec.ok, true);
});

test("check wrong answer", async () => {
  const r = await playerGame.check(secretOf(), p2.id, 1, 30);
  assert.equal(r.done, false); assert.equal(r.score, 0); assert.equal(r.rec.cells?.length, 6);
});

test("check unknown id throws", async () => {
  await assert.rejects(playerGame.check(secretOf(), "nope", 1, 30), { message: "Không tìm thấy cầu thủ" });
});

test("hostCells", () => {
  const s = secretOf();
  const h = playerGame.hostCells(s);
  assert.equal(h.cells.length, 6);
  KEYS.forEach((k, i) => assert.equal(h.step[i], s.order.indexOf(k)));
});
