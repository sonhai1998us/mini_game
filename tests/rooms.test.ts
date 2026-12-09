import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ORDER, cardOf, snapOf } from "@/lib/game";
import { MOCK_PLAYERS } from "@/lib/mockPlayers";
import { LATE, createRoom, guessInRoom, joinRoom, readRoom, roomView, skipTurn, startGame } from "@/lib/rooms";
import { store, type RoomRec } from "@/lib/store";
import type { RatingSecret } from "@/lib/games/rating";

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

test("stale game/turn rejected, nothing recorded", async () => {
  const code = await room(A, B);
  await startGame(code, H);
  await assert.rejects(guessInRoom(code, A, 1, 2, await secretPlayer(code)), { message: LATE });
  assert.equal((await store().getRoom(code))!.res.a.guesses.length, 0);
});

test("answer arriving after the host skipped is rejected, not silently dropped", async () => {
  const code = await room(A, B);
  await startGame(code, H);
  await skipTurn(code, H, 1, 1);
  await assert.rejects(guessInRoom(code, A, 1, 1, wrongFor(await secretPlayer(code))), { message: LATE });
});

test("double tap after my own answer ended the turn stays quiet", async () => {
  const code = await room(A);
  await startGame(code, H);
  const wrong = wrongFor(await secretPlayer(code));
  const r = await guessInRoom(code, A, 1, 1, wrong); // only player → turn moves on
  assert.equal(r.turn, 2);
  const again = await guessInRoom(code, A, 1, 1, wrong);
  assert.equal(again.res.a.guesses.length, 1);
});

test("timeout answer (null) is recorded without grading", async () => {
  const code = await room(A, B);
  await startGame(code, H);
  const r = await guessInRoom(code, A, 1, 1, null);
  assert.deepEqual(r.res.a.guesses[0], { id: null, left: 0, ok: false });
});

test("host sees no answer and only revealed clues until the question ends", async () => {
  const code = await room(A);
  await startGame(code, H);
  const v = await roomView((await readRoom(code))!, H);
  assert.equal(v.host?.cells.length, 6);
  assert.equal(v.host?.step.length, 6);
  assert.equal(v.host?.revealed, 2);
  // While playing the host knows no more than the players: no answer, only the revealed clues.
  assert.equal(v.answer, undefined);
  assert.equal(v.host?.cells.filter(Boolean).length, 2);
  await skipTurn(code, H, 1, 1);
  assert.equal((await roomView((await readRoom(code))!, H)).host?.cells.filter(Boolean).length, 3);
  for (let t = 2; t <= 5; t++) await skipTurn(code, H, 1, t);
  const end = await roomView((await readRoom(code))!, H);
  assert.ok(end.answer?.name && end.answer.sub);
  assert.equal(end.host?.cells.filter(Boolean).length, 6);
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

/* ---------- program walk + totals (Task 4) ---------- */
const TWO_ROUNDS = { rounds: [{ kind: "player", count: 2 }, { kind: "player", count: 1 }] };

/** Play the current question: `solver` answers right in turn 1, everyone else is skipped to the end. */
async function finishQuestion(code: string, solver?: typeof A) {
  let r = (await readRoom(code))!;
  if (solver) r = await guessInRoom(code, solver, r.game, 1, await secretPlayer(code));
  while (r.phase === "turn") r = await skipTurn(code, H, r.game, r.turn);
  return r;
}
const view = async (code: string, who = H) => roomView((await readRoom(code))!, who);
const totalOf = async (code: string, id: string) => (await view(code)).members.find((m) => m.id === id)?.total;

test("walks rounds and finishes", async () => {
  await store().saveProgram(TWO_ROUNDS);
  const code = await room(A, B);
  await startGame(code, H);
  assert.deepEqual((await view(code)).progress, { round: 1, rounds: 2, q: 1, qs: 2, finished: false });
  await finishQuestion(code); await startGame(code, H);
  assert.deepEqual((await view(code)).progress, { round: 1, rounds: 2, q: 2, qs: 2, finished: false });
  await finishQuestion(code); await startGame(code, H);
  assert.deepEqual((await view(code)).progress, { round: 2, rounds: 2, q: 1, qs: 1, finished: false });
  await finishQuestion(code);
  assert.equal((await view(code)).progress?.finished, true);
  assert.deepEqual((await view(code)).host?.program, [{ kind: "player", name: "Đoán cầu thủ", count: 2 }, { kind: "player", name: "Đoán cầu thủ", count: 1 }]);
});

test("totals add across questions", async () => {
  await store().saveProgram(TWO_ROUNDS);
  const code = await room(A, B);
  await startGame(code, H);
  const s1 = (await finishQuestion(code, A)).res.a.score;
  await startGame(code, H);
  const s2 = (await finishQuestion(code, A)).res.a.score;
  assert.ok(s1 > 0 && s2 > 0);
  assert.equal(await totalOf(code, "a"), s1 + s2);
  assert.equal(await totalOf(code, "b"), 0);
});

test("restart after finished resets totals, keeps used", async () => {
  await store().saveProgram({ rounds: [{ kind: "player", count: 1 }] });
  const code = await room(A);
  await startGame(code, H);
  await finishQuestion(code, A);
  assert.equal((await view(code)).progress?.finished, true);
  const used = (await store().getRoom(code))!.used.length;
  await startGame(code, H);
  const r = (await store().getRoom(code))!;
  assert.equal(r.step, 0);
  assert.deepEqual(r.total, {});
  assert.equal(r.used.length, Math.min(used + 1, 3)); // 3 pack items: grows until the pool repeats
  assert.equal(await totalOf(code, "a"), 0);
});

test("program snapshot is kept until restart", async () => {
  await store().saveProgram(TWO_ROUNDS);
  const code = await room(A);
  await startGame(code, H);
  await store().saveProgram({ rounds: [{ kind: "player", count: 5 }] });
  await finishQuestion(code); await startGame(code, H);
  assert.equal((await view(code)).progress?.qs, 2);
  assert.equal((await view(code)).progress?.rounds, 2);
  await finishQuestion(code); await startGame(code, H); await finishQuestion(code);
  await startGame(code, H); // restart picks up the new program
  assert.deepEqual((await view(code)).progress, { round: 1, rounds: 1, q: 1, qs: 5, finished: false });
});

test("late joiner starts at 0, a leaver does not break ranking", async () => {
  await store().saveProgram(TWO_ROUNDS);
  const C = { id: "c", nickname: "Chi" };
  const code = await room(A, B);
  await startGame(code, H);
  await finishQuestion(code, A);
  await startGame(code, H);
  await skipTurn(code, H, 2, 1);
  const r = await joinRoom(code, C);
  assert.equal(r.res.c.guesses.length, 1);
  assert.equal(await totalOf(code, "c"), 0);
  const { leaveRoom } = await import("@/lib/rooms");
  await leaveRoom(code, B);
  await finishQuestion(code);
  const v = await view(code);
  assert.deepEqual(v.members.map((m) => m.id).sort(), ["a", "c"]);
  assert.ok((v.members.find((m) => m.id === "a")?.total ?? 0) > 0);
});

test("old room in end without a program starts a new session", async () => {
  await store().saveProgram(TWO_ROUNDS);
  const now = Date.now();
  await store().insertRoom({
    code: "old2", hostId: "h", hostName: "Host", used: [], phase: "end", game: 3, turn: 5, deadline: now,
    members: [A], res: {}, secret: null, version: 1, createdAt: now, updatedAt: now,
  } as unknown as RoomRec);
  assert.equal((await view("old2")).progress, null);
  await startGame("old2", H);
  const r = (await store().getRoom("old2"))!;
  assert.equal(r.step, 0);
  assert.deepEqual((await view("old2")).progress, { round: 1, rounds: 2, q: 1, qs: 2, finished: false });
});

test("room plays a club question", async () => {
  await store().saveProgram({ rounds: [{ kind: "club", count: 1 }] });
  const code = await room(A);
  await startGame(code, H);
  const v = await view(code, A);
  assert.equal(v.info?.input, "club-grid");
  assert.equal(v.choices?.length, 22);
  assert.equal(v.clues.filter(Boolean).length, 2);
  const id = ((await store().getRoom(code))!.secret!.data as { id: string }).id;
  const r = await guessInRoom(code, A, 1, 1, id);
  assert.equal(r.res.a.done, true);
  assert.ok(r.res.a.score > 0);
});

test("between questions the ranking follows the session total", async () => {
  await store().saveProgram(TWO_ROUNDS);
  const code = await room(A, B);
  await startGame(code, H);
  await finishQuestion(code, A); // A scores ~1000 in turn 1
  await startGame(code, H);
  await skipTurn(code, H, 2, 1); await skipTurn(code, H, 2, 2);
  await guessInRoom(code, B, 2, 3, await secretPlayer(code)); // B scores less, in turn 3
  await finishQuestion(code);
  const v = await view(code);
  assert.equal(v.progress?.finished, false);
  const [first, second] = v.members;
  assert.ok(first.total > second.total, JSON.stringify(v.members));
  assert.equal(first.id, "a");
});

/* ---------- players shown this session (rating game cross-check) ---------- */
test("legacy room without shown still starts and records the player", async () => {
  await store().saveProgram({ rounds: [{ kind: "player", count: 1 }] });
  const code = await room(A);
  const raw = (await store().getRoom(code))!;
  delete (raw as Partial<RoomRec>).shown;
  await store().updateRoom({ ...raw, version: raw.version + 1 });
  await startGame(code, H);
  const r = (await store().getRoom(code))!;
  assert.deepEqual(r.shown, [await secretPlayer(code)]);
});

test("shown resets on a fresh session", async () => {
  await store().saveProgram({ rounds: [{ kind: "player", count: 1 }] });
  const code = await room(A);
  await startGame(code, H);
  await finishQuestion(code);
  await startGame(code, H); // program done → new session
  const r = (await store().getRoom(code))!;
  assert.deepEqual(r.shown, [await secretPlayer(code)]);
});

/* ---------- "Đoán rating" in rooms: sealed until the question ends ---------- */
const RATING_THEN_PLAYER = { rounds: [{ kind: "rating", count: 1 }, { kind: "player", count: 1 }] };
await store().savePackItem({ id: "rt-saka", kind: "rating", playerId: p1.id, card: cardOf(p1), addedAt: 1 });
const ratingOf = async (code: string) => ((await store().getRoom(code))!.secret!.data as RatingSecret).rating;
const guessFar = (r: number) => (r >= 6.5 ? "3.0" : "10.0"); // never within 0.1, so "ok" can't hide in a lucky guess

test("rating question ends when everyone answered and totals add up", async () => {
  await store().saveProgram(RATING_THEN_PLAYER);
  const code = await room(A, B);
  await startGame(code, H);
  assert.equal((await view(code, A)).info?.kind, "rating");
  await guessInRoom(code, A, 1, 1, "7");
  const r = await guessInRoom(code, B, 1, 1, "8");
  assert.equal(r.phase, "end");
  assert.equal(r.total.a, r.res.a.score);
  assert.equal(r.total.b, r.res.b.score);
});

test("nothing leaks while a rating question runs", async () => {
  await store().saveProgram(RATING_THEN_PLAYER);
  const code = await room(A, B);
  await startGame(code, H);
  const g = guessFar(await ratingOf(code));
  await guessInRoom(code, A, 1, 1, g);
  for (const who of [A, B, H]) {
    const v = await view(code, who);
    assert.equal(v.phase, "turn");
    assert.equal(v.answer, undefined, who.id);
    assert.ok(!/"rating":/.test(JSON.stringify(v)), who.id);
    assert.ok(v.scene, who.id);
    for (const m of v.members) { assert.equal(m.score, 0); assert.deepEqual(m.marks, []); assert.equal(m.done, false); assert.equal(m.guess, undefined); }
    assert.equal(v.members.find((m) => m.id === "a")!.answered, true);
    assert.equal(v.members.find((m) => m.id === "b")!.answered, false);
  }
  const me = (await view(code, A)).me!;
  assert.equal(me.guesses[0].id, Number(g).toFixed(1));
  assert.equal(me.guesses[0].ok, false);
  assert.equal(me.score, 0); assert.equal(me.done, false); assert.equal(me.answered, true);
});

test("at the end everyone sees the rating and each guess; no answer is null", async () => {
  await store().saveProgram(RATING_THEN_PLAYER);
  const code = await room(A, B);
  await startGame(code, H);
  const rating = await ratingOf(code);
  await guessInRoom(code, A, 1, 1, "6.5");
  await skipTurn(code, H, 1, 1);
  for (const who of [A, B, H]) {
    const v = await view(code, who);
    assert.equal(v.phase, "end");
    assert.equal(v.answer?.name, rating.toFixed(1));
    assert.equal(v.members.find((m) => m.id === "a")!.guess, "6.5");
    assert.equal(v.members.find((m) => m.id === "b")!.guess, null);
  }
});

test("a rating player is not the next 'Đoán cầu thủ' answer in the same session", async () => {
  await store().saveProgram(RATING_THEN_PLAYER);
  for (let i = 0; i < 5; i++) {
    const code = await room(A);
    await startGame(code, H);
    assert.equal(((await store().getRoom(code))!.secret!.data as RatingSecret).player.id, p1.id); // only Saka in the rating set
    await skipTurn(code, H, 1, 1);
    await startGame(code, H);
    assert.notEqual(await secretPlayer(code), p1.id);
  }
});

test("a late rating answer is rejected", async () => {
  await store().saveProgram(RATING_THEN_PLAYER);
  const code = await room(A, B);
  await startGame(code, H);
  await skipTurn(code, H, 1, 1);
  await assert.rejects(guessInRoom(code, A, 1, 1, "7"), { message: LATE });
});
