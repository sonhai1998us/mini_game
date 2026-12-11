import { test } from "node:test";
import assert from "node:assert/strict";
import { points } from "@/lib/game";
import { clubGame } from "@/lib/games/club";
import { GAMES } from "@/lib/games";
import { BIG_CLUBS, CLUB_IDS, getClub, type ClubInfo } from "@/lib/uniscore";

const ARSENAL = "c467w80old4rt8p", CHELSEA = "m2q3xlroxdan2ed";
const arsenal = async () => (await getClub(ARSENAL)) as ClubInfo;

test("club pool is the 22 clubs, BIG_CLUBS stays 26", () => {
  assert.equal(CLUB_IDS.length, 22);
  for (const gone of ["c9dxsq8oryrr5s2", "jqcfxzpoel7sdt6", "no03wnpogygrah5", "neo1xasoe6zr6iv"]) assert.ok(!CLUB_IDS.some(([id]) => id === gone));
  assert.equal(BIG_CLUBS.length, 26);
});

test("registered as a game", () => {
  assert.equal(GAMES.club, clubGame);
  assert.equal(clubGame.input, "club-grid");
  assert.equal(clubGame.turns, 5);
  assert.deepEqual(clubGame.labels, ["Năm", "Sân", "Cúp", "HLV", "Giải", "TP"]);
});

test("Arsenal cells", async () => {
  const c = clubGame.clues(await arsenal(), 6).map((x) => x!);
  assert.equal(c[0].text, "1886");
  assert.equal(c[1].text, "60.704");
  assert.equal(c[2].text, "50");
  assert.equal(c[3].label, "ESP"); assert.ok(c[3].img); assert.equal(c[3].round, true);
  assert.equal(c[4].label, "Premier League"); assert.ok(c[4].img);
  assert.equal(c[5].text, "London");
});

test("clues reveal from the left, hints say when", async () => {
  const s = await arsenal();
  const c = clubGame.clues(s, 2);
  assert.ok(c[0] && c[1]);
  assert.deepEqual(c.slice(2), [null, null, null, null]);
  assert.deepEqual(clubGame.hints(s), ["Hiện khi bắt đầu", "Hiện khi bắt đầu", "Mở sau lượt sai thứ 1", "Mở sau lượt sai thứ 2", "Mở sau lượt sai thứ 3", "Mở sau lượt sai thứ 4"]);
  assert.deepEqual(clubGame.hostCells(s).step, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(clubGame.answer(s).name, "Arsenal");
  assert.deepEqual(clubGame.answer(s).sub, "Premier League");
});

test("check right, wrong, invalid", async () => {
  const s = await arsenal();
  const right = await clubGame.check(s, ARSENAL, 1, 30);
  assert.equal(right.done, true); assert.equal(right.score, points(1, 30)); assert.equal(right.rec.ok, true);
  const wrong = await clubGame.check(s, CHELSEA, 2, 12.34);
  assert.equal(wrong.done, false); assert.equal(wrong.score, 0); assert.equal(wrong.rec.cells, undefined);
  assert.equal(wrong.rec.name, "Chelsea"); assert.equal(wrong.rec.left, 12.3);
  await assert.rejects(clubGame.check(s, "xyz", 1, 30), { message: "CLB không hợp lệ" });
});

test("pick avoids used, falls back when all are used", async () => {
  const all = CLUB_IDS.map(([id]) => "club:" + id);
  const last = await clubGame.pick(new Set(all.slice(0, 21)));
  assert.equal(last?.key, all[21]);
  assert.ok(await clubGame.pick(new Set(all)));
});

test("choices are the 22 clubs with logos", () => {
  const ch = clubGame.choices!();
  assert.equal(ch.length, 22);
  assert.ok(ch.every((c) => c.id && c.name && c.img.includes("/team/")));
});

test("points: a late right answer beats an early one in the next turn", () => {
  assert.equal(points(1, 30), 1000); assert.equal(points(1, 0), 900); assert.equal(points(5, 0), 100);
  for (let t = 1; t < 5; t++) assert.ok(points(t, 0) > points(t + 1, 30), `turn ${t}`);
});
