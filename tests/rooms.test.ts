import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ORDER, cardOf, snapOf } from "@/lib/game";
import { MOCK_PLAYERS } from "@/lib/mockPlayers";
import { createRoom, guessInRoom, joinRoom, readRoom, roomView, skipTurn, startGame } from "@/lib/rooms";
import { store, type RoomRec } from "@/lib/store";

const H = { id: "h", nickname: "Host" }, A = { id: "a", nickname: "An" }, B = { id: "b", nickname: "Bình" };
const [p1, p2, p3] = MOCK_PLAYERS;
for (const [i, p] of [p1, p2, p3].entries())
  await store().savePackItem({ id: "k" + i, playerId: p.id, order: DEFAULT_ORDER, snap: snapOf(p), answer: cardOf(p), addedAt: i });

async function room(...members: typeof A[]) {
  const r = await createRoom(H);
  for (const m of members) await joinRoom(r.code, m);
  return r.code;
}
const secretPlayer = async (code: string) => ((await store().getRoom(code))!.secret!.data as { playerId: string }).playerId;
const wrongFor = (id: string) => [p1, p2, p3].find((p) => p.id !== id)!.id;

test("start + correct guess scores like before", async () => {
  const code = await room(A, B);
  await startGame(code, H);
  const ans = await secretPlayer(code);
  const r = await guessInRoom(code, A, 1, 1, ans);
  assert.equal(r.res.a.done, true);
  assert.ok(r.res.a.score > 0);
  assert.ok((await roomView(r, A)).answer);
  const vb = await roomView(r, B);
  assert.equal(vb.answer, undefined);
  assert.equal(vb.clues.filter(Boolean).length, 2);
  assert.equal(vb.info?.kind, "player");
  assert.equal(vb.info?.turns, 5);
});

test("duplicate answer rejected", async () => {
  const code = await room(A, B);
  await startGame(code, H);
  const wrong = wrongFor(await secretPlayer(code));
  await guessInRoom(code, A, 1, 1, wrong);
  await skipTurn(code, H, 1, 1);
  await assert.rejects(guessInRoom(code, A, 1, 2, wrong), { message: "Bạn đã trả lời đáp án này rồi" });
});

test("stale game/turn ignored", async () => {
  const code = await room(A, B);
  await startGame(code, H);
  const r = await guessInRoom(code, A, 1, 2, await secretPlayer(code));
  assert.equal(r.res.a.guesses.length, 0);
});

test("timeout answer (null) is recorded without grading", async () => {
  const code = await room(A, B);
  await startGame(code, H);
  const r = await guessInRoom(code, A, 1, 1, null);
  assert.deepEqual(r.res.a.guesses[0], { id: null, left: 0, ok: false });
});

test("host view shows every clue with its reveal step", async () => {
  const code = await room(A);
  await startGame(code, H);
  const v = await roomView((await readRoom(code))!, H);
  assert.equal(v.host?.cells.length, 6);
  assert.equal(v.host?.step.length, 6);
  assert.equal(v.host?.revealed, 2);
  assert.ok(v.answer?.name && v.answer.sub);
});

test("legacy room keeps playing", async () => {
  const now = Date.now();
  const legacy = {
    code: "old1", hostId: "h", hostName: "Host", used: ["k1"], phase: "turn", game: 1, turn: 1, deadline: now + 30_000,
    members: [A], res: { a: { guesses: [], score: 0, done: false } },
    secret: { playerId: p2.id, order: DEFAULT_ORDER, snap: snapOf(p2), answer: cardOf(p2) },
    version: 1, createdAt: now, updatedAt: now,
  } as unknown as RoomRec;
  await store().insertRoom(legacy);
  const v0 = await roomView((await readRoom("old1"))!, A);
  assert.equal(v0.info?.kind, "player");
  const r = await guessInRoom("old1", A, 1, 1, p2.id);
  assert.equal(r.res.a.done, true);
  assert.deepEqual(r.used, ["player:k1"]);
});
