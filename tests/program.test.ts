import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROGRAM, locate, questionCount, validProgram } from "@/lib/program";
import { store } from "@/lib/store";

const P = { rounds: [{ kind: "player", count: 3 }, { kind: "player", count: 2 }] };

test("validProgram accepts a good program", () => {
  assert.deepEqual(validProgram({ rounds: [{ kind: "player", count: 3 }] }), { rounds: [{ kind: "player", count: 3 }] });
});

test("validProgram rejects bad input", () => {
  const r = (kind: string, count: number) => ({ kind, count });
  for (const bad of [
    { rounds: [] }, { rounds: Array.from({ length: 11 }, () => r("player", 1)) },
    { rounds: [r("player", 0)] }, { rounds: [r("player", 11)] }, { rounds: [r("player", 2.5)] },
    { rounds: [r("nope", 1)] }, null, "x", {},
  ]) assert.equal(validProgram(bad), null, JSON.stringify(bad));
});

test("default program", () => {
  assert.deepEqual(DEFAULT_PROGRAM, { rounds: [{ kind: "player", count: 5 }] });
});

test("questionCount", () => assert.equal(questionCount(P), 5));

test("locate walks rounds", () => {
  assert.deepEqual(locate(P, 0), { round: 1, rounds: 2, q: 1, qs: 3, kind: "player" });
  assert.deepEqual(locate(P, 3), { round: 2, rounds: 2, q: 1, qs: 2, kind: "player" });
  assert.deepEqual(locate(P, 4), { round: 2, rounds: 2, q: 2, qs: 2, kind: "player" });
  assert.equal(locate(P, 5), null);
  assert.equal(locate(P, -1), null);
});

test("memory store keeps a copy of the program", async () => {
  assert.equal(await store().getProgram(), null);
  const p = structuredClone(P);
  await store().saveProgram(p);
  p.rounds[0].count = 9;
  assert.deepEqual(await store().getProgram(), P);
});
