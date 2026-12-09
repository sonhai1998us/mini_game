import { test } from "node:test";
import assert from "node:assert/strict";
import { closest, parseGuess, pickStats, ratingOk, ratingScore, roundRating, statCells } from "@/lib/rating";

// Messi vs Algeria (World Cup 2026), captured from uniscore's arrangement endpoint.
const RAW = { rating: 10, goals: 3, xg: 0.5694, assists: 0, penalty: 0, penalty_goals: 0, freekicks: 1, freekick_goals: 0, yellow_cards: 0, red_cards: 0, starts: 1, minutes_played: 80,
  shots: 6, shots_on_target: 4, blocked_shots: 0, offsides: 1, counter_attacks: 0, counter_attack_shots: 0, counter_attack_goals: 0,
  key_passes: 2, passes: 37, passes_accuracy: 30, crosses: 3, crosses_accuracy: 1, long_balls: 0, long_balls_accuracy: 0,
  tackles: 2, tackles_won: 2, interceptions: 0, clearances: 1, blocks: 0, recoveries: 3, duels_won: "3/8", aerial_duels_won: "0/0",
  big_chances: 0, big_chances_missed: 0, dribble_succ: 0, poss_losts: 15, fouls: 1, was_fouled: 1, error_lead_to_goal: 0, own_goals: 0,
  dribble: 2, dispossessed: 2, yellow2red_cards: 0, hit_woodwork: 0, tackles_succ: 0, shots_ibox: 0, shots_obox: 0 };

test("catalogue: 31 cells, never the rating, pairs merged", () => {
  const all = statCells(RAW);
  assert.equal(all.length, 31);
  assert.ok(!all.some((c) => c.key === "rating" || c.key === "starts" || c.key === "tackles_succ"));
  assert.equal(all.find((c) => c.key === "shots")!.text, "4/6 cú sút trúng đích");
  assert.equal(all.find((c) => c.key === "passes")!.text, "30/37 đường chuyền chính xác");
  assert.equal(all.find((c) => c.key === "xg")!.text, "xG 0.57");
  assert.equal(all.find((c) => c.key === "minutes_played")!.text, "80 phút");
  assert.equal(all.find((c) => c.key === "poss_losts")!.text, "mất bóng 15 lần");
  assert.equal(all.find((c) => c.key === "duels_won")!.text, "3/8 pha tranh chấp thắng");
  assert.equal(all.find((c) => c.key === "aerial_duels_won")!.nonZero, false);
  assert.equal(all.find((c) => c.key === "crosses")!.nonZero, true); // 1/3: numerator or denominator non-zero
  assert.equal(all.find((c) => c.key === "long_balls")!.nonZero, false);
  assert.equal(all.find((c) => c.key === "cards")!.text, "không thẻ");
  assert.equal(all.find((c) => c.key === "cards")!.nonZero, false);
});

test("cards wording", () => {
  const t = (y: number, r: number) => statCells({ yellow_cards: y, red_cards: r }).find((c) => c.key === "cards")!.text;
  assert.equal(t(1, 0), "1 thẻ vàng");
  assert.equal(t(0, 1), "1 thẻ đỏ");
  assert.equal(t(1, 1), "1 thẻ vàng, 1 thẻ đỏ");
});

test("pickStats: 6 distinct cells, non-zero first", () => {
  const nz = new Set(statCells(RAW).filter((c) => c.nonZero).map((c) => c.key));
  assert.ok(nz.size >= 6);
  for (let i = 0; i < 50; i++) {
    const six = pickStats(RAW);
    assert.equal(six.length, 6);
    assert.equal(new Set(six.map((c) => c.key)).size, 6);
    assert.ok(six.every((c) => nz.has(c.key)));
    assert.ok(six.every((c) => Object.keys(c).sort().join() === "key,text")); // no internal fields leak out
  }
});

test("pickStats: tops up with zero cells when fewer than 6 are non-zero", () => {
  const sparse = { minutes_played: 12, goals: 0, assists: 0, fouls: 0, offsides: 0, blocks: 0, interceptions: 0 };
  const six = pickStats(sparse);
  assert.equal(six.length, 6);
  assert.ok(six.some((c) => c.key === "minutes_played"));
});

test("missing fields are never picked", () => assert.deepEqual(pickStats({ minutes_played: 90 }).map((c) => c.key), ["minutes_played"]));

test("roundRating half-up and clamp", () => {
  assert.equal(roundRating(7.05), 7.1);
  assert.equal(roundRating(6.59), 6.6);
  assert.equal(roundRating(6.03), 6);
  assert.equal(roundRating(10), 10);
  assert.equal(roundRating(11), 10);
  assert.equal(roundRating(2.2), 3);
});

test("parseGuess", () => {
  assert.equal(parseGuess("8,4"), 8.4);
  assert.equal(parseGuess(" 7 "), 7);
  assert.equal(parseGuess("8.45"), 8.5);
  assert.equal(parseGuess("3"), 3);
  assert.equal(parseGuess("10.0"), 10);
  for (const bad of ["abc", "", "2.9", "10.1", "NaN", "1e3", "Infinity", "8.4.1"]) assert.equal(parseGuess(bad), null, bad);
});

test("ratingScore", () => {
  assert.equal(ratingScore(8.4, 8.4, 30), 1000);
  assert.equal(ratingScore(8.0, 8.4, 30), 800);
  assert.equal(ratingScore(6.4, 8.4, 30), 0);
  assert.equal(ratingScore(3, 9, 30), 0);
  assert.equal(ratingScore(8.4, 8.4, 0), 500);
  assert.equal(ratingScore(10, 10, 15), 750);
  assert.equal(ratingScore(7.3, 7.2, 30), 950); // 0.1 off, no float drift
});

test("ratingOk within 0.1", () => {
  assert.ok(ratingOk(8.3, 8.4));
  assert.ok(ratingOk(7.3, 7.2));
  assert.ok(!ratingOk(8.2, 8.4));
});

test("closest: ties and nobody", () => {
  assert.deepEqual(closest([{ id: "a", guess: 8 }, { id: "b", guess: 8.8 }, { id: "c", guess: 7 }, { id: "d", guess: null }], 8.4).sort(), ["a", "b"]);
  assert.deepEqual(closest([{ id: "d", guess: null }], 8.4), []);
  assert.deepEqual(closest([], 8.4), []);
});
