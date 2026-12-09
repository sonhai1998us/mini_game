import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_ORDER, cardOf, snapOf } from "@/lib/game";
import { MOCK_PLAYERS } from "@/lib/mockPlayers";
import { SupabaseStore, store, type RatingPackItem } from "@/lib/store";

const [p1, p2] = MOCK_PLAYERS;
const ratingItem = (id: string, p = p2): RatingPackItem => ({ id, kind: "rating", playerId: p.id, card: cardOf(p), addedAt: Date.now() });

test("the two packs never mix (memory store)", async () => {
  await store().savePackItem({ id: "k1", playerId: p1.id, order: DEFAULT_ORDER, snap: snapOf(p1), answer: cardOf(p1), addedAt: 1 });
  await store().savePackItem(ratingItem("rt1"));
  assert.deepEqual((await store().listPack()).map((x) => x.id), ["k1"]);
  assert.deepEqual((await store().listRatingPack()).map((x) => x.id), ["rt1"]);
  await store().deletePackItem("rt1");
  assert.deepEqual(await store().listRatingPack(), []);
  assert.equal((await store().listPack()).length, 1);
});

/** A Supabase stub that records the filter calls of each room_pack query and returns no rows. */
function recordingDb() {
  const calls: string[][] = [];
  const db = {
    from: () => {
      const mine: string[] = [];
      calls.push(mine);
      const q: Record<string, unknown> = {};
      for (const m of ["select", "order", "limit", "is", "eq"]) q[m] = (...a: unknown[]) => { mine.push(`${m}(${a.map((x) => JSON.stringify(x)).join(",")})`); return q; };
      q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
      return q;
    },
  } as unknown as SupabaseClient;
  return { db, calls };
}

test("Supabase: each pack filters by kind in the query, before the row limit", async () => {
  const { db, calls } = recordingDb();
  const s = new SupabaseStore(db);
  await s.listPack();
  await s.listRatingPack();
  const [player, rating] = calls;
  assert.ok(player.includes('is("data->>kind",null)'), player.join(" "));
  assert.ok(rating.includes('eq("data->>kind","rating")'), rating.join(" "));
  for (const c of [player, rating]) assert.ok(c.findIndex((x) => x.startsWith("limit")) > c.findIndex((x) => /^(is|eq)\(/.test(x)));
});
