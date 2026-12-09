import { test } from "node:test";
import assert from "node:assert/strict";
import { heatmap, matchStats, recentMatches, shotmap } from "@/lib/uniscore";

const SAKA = "a8qv3rl7657pr1c", HAALAND = "5z3v0blgl20rq93";

test("mock matches carry rating, team and score", async () => {
  const m = await recentMatches(SAKA);
  assert.ok(m.length >= 5);
  assert.ok(m.some((x) => x.bench));
  assert.ok(m.every((x) => typeof x.homeScore === "number" && typeof x.awayScore === "number" && x.teamId && x.at > 0 && x.finished));
  assert.ok(m.every((x) => x.home.name && x.away.name && x.tournament));
});

test("matchStats is flat and has rating + minutes", async () => {
  const [m] = (await recentMatches(HAALAND)).filter((x) => !x.bench);
  const s = (await matchStats(m.id, HAALAND))!;
  assert.equal(typeof s.rating, "number");
  assert.equal(typeof s.minutes_played, "number");
  assert.equal(typeof s.shots, "number"); // from attacking_stat, flattened
});

test("heat and shot maps", async () => {
  const [m] = (await recentMatches(HAALAND)).filter((x) => !x.bench);
  const h = await heatmap(m.id, HAALAND);
  assert.ok(h.length > 0 && h.every((p) => typeof p.x === "number" && typeof p.y === "number"));
  const shots = await shotmap(m.id, HAALAND);
  assert.ok(shots.every((s) => typeof s.x === "number" && typeof s.type === "string"));
});

test("unknown match gives empty data", async () => {
  assert.equal(await matchStats("zzzzzzzz", HAALAND), null);
  assert.deepEqual(await heatmap("zzzzzzzz", HAALAND), []);
  assert.deepEqual(await shotmap("zzzzzzzz", HAALAND), []);
  assert.deepEqual(await recentMatches("sybadnlgm0gsdt6"), []); // a mock player without rating data
});

test("bad ids give empty results", async () => {
  assert.deepEqual(await recentMatches("../x"), []);
  assert.equal(await matchStats("bad id", HAALAND), null);
  assert.deepEqual(await heatmap("x", "../y"), []);
});
