import { test } from "node:test";
import assert from "node:assert/strict";
import { cardOf } from "@/lib/game";
import { GAMES, GAME_KINDS } from "@/lib/games";
import { ratingGame, type RatingSecret } from "@/lib/games/rating";
import { MOCK_PLAYERS } from "@/lib/mockPlayers";
import { MOCK_RATING } from "@/lib/mockRating";
import { store } from "@/lib/store";

const byId = (id: string) => MOCK_PLAYERS.find((p) => p.id === id)!;
const SAKA = "a8qv3rl7657pr1c", HAALAND = "5z3v0blgl20rq93", MBAPPE = "sybadnlgm0gsdt6";
const add = (id: string, playerId: string) => store().savePackItem({ id, kind: "rating", playerId, card: cardOf(byId(playerId)), addedAt: Date.now() });
const pick = async (used = new Set<string>(), shown?: Set<string>, rand?: () => number) => (await ratingGame.pick(used, shown, rand))?.secret as RatingSecret;
/** Matches the picker must never use: bench appearances and the 10-minute cameo. */
const unusable = new Set(Object.values(MOCK_RATING).flatMap((d) => d.matches.filter((m) => m.bench || Number(d.stats[m.id]?.minutes_played ?? 0) < 30).map((m) => m.id)));

test("registered", () => {
  assert.equal(GAMES.rating, ratingGame);
  assert.equal(ratingGame.turns, 1);
  assert.equal(ratingGame.input, "rating-slider");
  assert.equal(ratingGame.sealed, true);
  assert.ok(GAME_KINDS.some((k) => k.kind === "rating" && k.name === "Đoán rating"));
});

test("empty pack throws a message for the admin", async () => {
  await assert.rejects(ratingGame.pick(new Set()), { message: "Admin chưa soạn bộ cầu thủ cho trò Đoán rating" });
});

test("no usable match gives null", async () => {
  await add("rtm", MBAPPE); // no rating data in the mock
  assert.equal(await ratingGame.pick(new Set()), null);
  await store().deletePackItem("rtm");
});

test("pick builds a full question from a usable match", async () => {
  await add("rts", SAKA); await add("rth", HAALAND);
  assert.ok(unusable.size >= 2);
  for (let i = 0; i < 20; i++) {
    const got = (await ratingGame.pick(new Set()))!;
    assert.match(got.key, /^rating:rt[sh]$/);
    const s = got.secret as RatingSecret;
    assert.equal(s.stats.length, 6);
    assert.ok(s.rating >= 3 && s.rating <= 10 && Math.round(s.rating * 10) / 10 === s.rating);
    assert.ok(!unusable.has(s.match.id), s.match.id);
    assert.equal(s.player.name, byId(s.player.id).name);
    const scene = ratingGame.scene!(s) as Record<string, unknown>;
    assert.ok(!("rating" in scene));
    assert.ok(!JSON.stringify(scene).includes('"rating"'));
  }
});

test("map choice follows the draw; no shots means no shot map", async () => {
  assert.equal((await pick(new Set(), undefined, () => 0.1)).map?.type, "heat");
  assert.equal((await pick(new Set(), undefined, () => 0.9)).map, null);
  const s = await pick(new Set(), undefined, () => 0.5);
  const hasShots = (MOCK_RATING[s.player.id].shots[s.match.id] ?? []).length > 0;
  assert.equal(s.map?.type ?? null, hasShots ? "shot" : null);
});

test("players shown this session are skipped while others remain", async () => {
  for (let i = 0; i < 10; i++) assert.equal((await pick(new Set(), new Set([SAKA]))).player.id, HAALAND);
  assert.ok(await pick(new Set(), new Set([SAKA, HAALAND]))); // everyone shown: still a question
});

test("check scores the guess", async () => {
  const s = { ...(await pick()), rating: 8.4 };
  const r = await ratingGame.check(s, "8,4", 1, 30);
  assert.equal(r.done, true); assert.equal(r.score, 1000);
  assert.equal(r.rec.id, "8.4"); assert.equal(r.rec.ok, true);
  const far = await ratingGame.check(s, "6", 1, 30);
  assert.equal(far.score, 0); assert.equal(far.rec.ok, false); assert.equal(far.done, true);
  await assert.rejects(ratingGame.check(s, "2", 1, 30), { message: "Rating phải từ 3.0 đến 10.0" });
});

test("answer card and subject", async () => {
  const s = { ...(await pick()), rating: 7 };
  const a = ratingGame.answer(s);
  assert.equal(a.name, "7.0");
  assert.ok(a.sub.startsWith(s.player.name + " · "));
  assert.equal(ratingGame.subject?.(s), s.player.id);
  assert.deepEqual(ratingGame.clues(s, 6), []);
});
