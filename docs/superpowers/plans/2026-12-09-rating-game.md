# Trò "Đoán rating" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm trò thứ ba "Đoán rating" vào phòng chơi: admin soạn bộ cầu thủ riêng, hệ thống rút trận + 6 ô thông số + (có thể) heat/shot map, người chơi đoán rating bằng thanh trượt, điểm theo độ lệch.

**Architecture:** Luật thuần (danh mục ô, rút ô, làm tròn, chấm điểm, người sát nhất) nằm ở `lib/rating.ts`, test không cần mạng. Dữ liệu Uniscore thêm 4 hàm trong `lib/uniscore.ts`, có nhánh mock từ `lib/mockRating.ts`. Trò là `lib/games/rating.ts` theo `GameDef`; `GameDef` thêm 3 trường tuỳ chọn (`subject`, `sealed`, `scene`) để phòng chơi ghi cầu thủ đã xuất hiện trong buổi, giấu kết quả tới hết câu, và gửi dữ liệu màn chơi riêng. Giao diện là component mới, không dùng `Board`.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Supabase (bảng `room_pack` sẵn có), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-09-rating-game-design.md` (đọc kèm; plan tham chiếu §).

## Global Constraints

- Không thêm dependency, không thêm bảng/cột, không phải chạy SQL trên Supabase.
- Rating thật chỉ ở server cho tới khi câu kết thúc (`phase = "end"`), kể cả với chủ phòng và người đã trả lời.
- Văn bản giao diện tiếng Việt; style theo `app/globals.css` (class `card`, `prow`, `btn`, `dock`, `big`, `lead`, `err`…).
- `UNISCORE_MOCK=1` (dev offline, `npm test`) phải chạy được trò rating.
- Giữ nguyên: khoá "Câu tiếp theo" 4 giây, câu trả lời trễ bị từ chối với `LATE`, lỗi mạng của poll không hiện, chủ phòng không thấy đáp án khi đang chơi.
- Sau mỗi task: `npm test` và `npm run typecheck` sạch. Commit local mỗi task; **không push** trừ khi chủ dự án bảo.

## Review Focus

1. Uniscore không có trận nào đạt điều kiện cho mọi cầu thủ thử (cầu thủ chấn thương lâu, API lỗi): chủ phòng thấy "Không lấy được câu hỏi, thử lại", phòng giữ nguyên trạng thái. → test ở Task 4.
2. Điện thoại gửi số kiểu "8,4" hoặc "8.45" hoặc " 7 ": server chấp nhận và làm tròn về 0.1; "abc", "2.9", "10.1" bị từ chối. → test ở Task 1.
3. Người vào phòng giữa câu rating hoặc không trả lời: hết câu hiện "Không trả lời", không làm hỏng dòng "Sát nhất". → test ở Task 5.
4. Rating 10 và người đoán 10.0, hoặc rating 3.x: biên của thang không lệch điểm. → test ở Task 1.
5. Phòng cũ trong DB (không có `shown`) chơi tiếp bình thường sau deploy. → test ở Task 3.

---

### Task 1: Luật thuần của trò rating

**Files:**
- Create: `lib/rating.ts`
- Test: `tests/rating.test.ts`

**Interfaces:**
- Produces:
  - `type RawStats = Record<string, number | string>` (các nhóm `match_stat`, `attacking_stat`… của `arrangement` gộp phẳng một cấp).
  - `interface StatCell { key: string; text: string }`
  - `statCells(raw: RawStats): (StatCell & { nonZero: boolean })[]`: mọi ô của danh mục spec §4.3 mà dữ liệu có (bỏ ô thiếu trường), đúng thứ tự bảng.
  - `pickStats(raw: RawStats, rand?: () => number): StatCell[]`: 6 ô; ưu tiên `nonZero`, thiếu thì bù ô 0; ít hơn 6 ô tồn tại thì trả hết.
  - `roundRating(x: number): number`: làm tròn nửa lên 1 chữ số, kẹp 3.0–10.0. Chống lỗi số thực: `Math.round(x * 10 + 1e-9) / 10`.
  - `parseGuess(raw: string): number | null`: bỏ khoảng trắng, đổi `,` thành `.`, phải là số, làm tròn như `roundRating` nhưng **không kẹp**; ngoài 3.0–10.0 trả null.
  - `ratingScore(guess: number, rating: number, leftSec: number): number` = `round(1000 × max(0, 1 − |g−r|/2) × (0.5 + 0.5 × min(30, max(0, leftSec))/30))`, trong đó `|g−r|` được làm tròn về 0.1 trước (tránh 0.39999).
  - `ratingOk(guess: number, rating: number): boolean` = độ lệch (làm tròn 0.1) `<= 0.1`.
  - `closest(guesses: { id: string; guess: number | null }[], rating: number): string[]`: id của mọi người có độ lệch nhỏ nhất; bỏ `null`; không ai đoán → `[]`.
- Câu chữ ô: dùng đúng cột "Hiển thị mẫu" của spec §4.3 với số thật (ví dụ `"4/6 cú sút trúng đích"`, `"xG 0.57"` với xG làm tròn 2 chữ số, `"mất bóng 15 lần"`, thẻ: `"1 thẻ vàng"` / `"1 thẻ đỏ"` / `"1 thẻ vàng, 1 thẻ đỏ"` / `"không thẻ"`). Ô ghép coi là khác 0 khi tử hoặc mẫu khác 0; `duels_won`/`aerial_duels_won` là chuỗi `"a/b"`, khác 0 khi `b > 0`. Ô "Thẻ phạt" là 0 khi không thẻ.

- [ ] **Step 1: Viết test thất bại** (`tests/rating.test.ts`), dùng mẫu thật của Messi (spec §4.1) làm `RAW`:

```ts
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
  assert.equal(all.find((c) => c.key === "aerial_duels_won")!.nonZero, false);
  assert.equal(all.find((c) => c.key === "cards")!.text, "không thẻ");
});
test("pickStats: 6 cells, non-zero first", () => {
  for (let i = 0; i < 50; i++) {
    const six = pickStats(RAW);
    assert.equal(six.length, 6);
    assert.equal(new Set(six.map((c) => c.key)).size, 6);
    const nz = new Set(statCells(RAW).filter((c) => c.nonZero).map((c) => c.key));
    assert.ok(six.every((c) => nz.has(c.key))); // RAW has >= 6 non-zero cells
  }
});
test("pickStats: tops up with zero cells when fewer than 6 are non-zero", () => {
  const sparse = { minutes_played: 12, goals: 0, assists: 0, fouls: 0, offsides: 0, blocks: 0, interceptions: 0 };
  const six = pickStats(sparse);
  assert.equal(six.length, 6);
  assert.ok(six.some((c) => c.key === "minutes_played"));
});
test("missing fields are never picked", () => assert.equal(pickStats({ minutes_played: 90 }).length, 1));
test("roundRating half-up and clamp", () => {
  assert.equal(roundRating(7.05), 7.1); assert.equal(roundRating(6.59), 6.6); assert.equal(roundRating(10), 10);
  assert.equal(roundRating(11), 10); assert.equal(roundRating(2.2), 3);
});
test("parseGuess", () => {
  assert.equal(parseGuess("8,4"), 8.4); assert.equal(parseGuess(" 7 "), 7); assert.equal(parseGuess("8.45"), 8.5);
  assert.equal(parseGuess("3"), 3); assert.equal(parseGuess("10.0"), 10);
  for (const bad of ["abc", "", "2.9", "10.1", "NaN", "1e3"]) assert.equal(parseGuess(bad), null);
});
test("ratingScore", () => {
  assert.equal(ratingScore(8.4, 8.4, 30), 1000);
  assert.equal(ratingScore(8.0, 8.4, 30), 800);
  assert.equal(ratingScore(6.4, 8.4, 30), 0);
  assert.equal(ratingScore(3, 9, 30), 0);
  assert.equal(ratingScore(8.4, 8.4, 0), 500);
  assert.equal(ratingScore(10, 10, 15), 750);
});
test("ratingOk within 0.1", () => { assert.ok(ratingOk(8.3, 8.4)); assert.ok(!ratingOk(8.2, 8.4)); });
test("closest: ties and nobody", () => {
  assert.deepEqual(closest([{ id: "a", guess: 8 }, { id: "b", guess: 8.8 }, { id: "c", guess: 7 }, { id: "d", guess: null }], 8.4).sort(), ["a", "b"]);
  assert.deepEqual(closest([{ id: "d", guess: null }], 8.4), []);
});
```

- [ ] **Step 2:** `npm test` → các test mới FAIL (module không tồn tại).
- [ ] **Step 3:** Viết `lib/rating.ts` theo Interfaces. Danh mục là một mảng 31 mục `{ key, has(raw), value(raw) → {text, nonZero} }` theo bảng spec §4.3 (key ô ghép = trường mẫu số: `shots`, `passes`, `crosses`, `long_balls`, `tackles`, `dribble`, `penalty`, `freekicks`; ô thẻ key `cards`). Trộn bằng Fisher–Yates với `rand`.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** `git add lib/rating.ts tests/rating.test.ts docs/superpowers/specs/2026-12-09-rating-game-design.md docs/superpowers/plans/2026-12-09-rating-game.md && git commit -m "feat(rating): stat catalogue, picking, rounding and scoring rules"` (kèm spec + plan).

---

### Task 2: Dữ liệu Uniscore + mock

**Files:**
- Modify: `lib/uniscore.ts` (thêm hàm, cuối file)
- Create: `lib/mockRating.ts`
- Test: `tests/rating-data.test.ts`

**Interfaces:**
- Consumes: `RawStats` (Task 1), `get()` sẵn có, `MOCK`.
- Produces (trong `lib/uniscore.ts`):
  - `interface RatedMatch { id: string; tournament: string; home: { id: string; name: string }; away: { id: string; name: string }; homeScore: number; awayScore: number; at: number /* unix giây */; teamId: string /* playedForTeamMap */; rating: number | null /* statisticsMap */; bench: boolean; finished: boolean /* status.type === "finished" */ }`
  - `recentMatches(playerId: string): Promise<RatedMatch[]>` ← `football/player/{id}/events/last/0`, revalidate 3600. Lỗi → `[]`.
  - `matchStats(eventId: string, playerId: string): Promise<RawStats | null>` ← `.../statistics/arrangement`, gộp phẳng các nhóm object trong `data.statistics`. Lỗi → null.
  - `interface HeatPoint { x: number; y: number }`, `heatmap(eventId, playerId): Promise<HeatPoint[]>` ← `.../heatmap`.
  - `interface Shot { x: number; y: number; type: string; xg: number | null; minute: number }`, `shotmap(eventId, playerId): Promise<Shot[]>` ← `.../shotmap`, `x,y` lấy từ `playerCoordinates`, `type` = `shotType`, `xg` = `Number(xg)` hoặc null, `minute` = `time`. Lỗi → `[]`.
  - Id đầu vào kiểm tra `/^[a-z0-9]{6,24}$/` như `getPlayer`; sai → giá trị rỗng, không gọi mạng.
- Produces (`lib/mockRating.ts`): `MOCK_RATING: Record<string /* playerId */, { matches: RatedMatch[]; stats: Record<string, RawStats>; heat: Record<string, HeatPoint[]>; shots: Record<string, Shot[]> }>` cho **Saka `a8qv3rl7657pr1c`** và **Haaland `5z3v0blgl20rq93`**.

- [ ] **Step 1: Chụp dữ liệu mock thật.** Viết script tạm (ngoài repo, chạy `python3 -I`) gọi 4 endpoint (header `origin`/`referer` như `get()`), với mỗi cầu thủ giữ 5 trận có rating gần nhất cùng `arrangement`, heat map, shot map; in ra TypeScript cho `lib/mockRating.ts` (comment đầu file ghi nguồn và ngày chụp, như `mockClubs.ts`). Rồi **sửa tay** để có đủ ca kiểm thử: Saka thêm 1 trận `bench: true` (rating có) và 1 trận `minutes_played: 20`; Haaland có 1 trận `shots` rỗng. Toàn bộ Haaland giữ ≥ 2 trận đạt điều kiện.
- [ ] **Step 2: Viết test thất bại** `tests/rating-data.test.ts` (chạy mock):

```ts
test("mock matches carry rating, team and score", async () => {
  const m = await recentMatches("a8qv3rl7657pr1c");
  assert.ok(m.length >= 5);
  assert.ok(m.some((x) => x.bench));
  assert.ok(m.every((x) => typeof x.homeScore === "number" && x.teamId && x.at > 0));
});
test("matchStats is flat and has rating + minutes", async () => {
  const [m] = (await recentMatches("5z3v0blgl20rq93")).filter((x) => !x.bench);
  const s = (await matchStats(m.id, "5z3v0blgl20rq93"))!;
  assert.equal(typeof s.rating, "number"); assert.equal(typeof s.minutes_played, "number");
});
test("bad ids give empty results", async () => {
  assert.deepEqual(await recentMatches("../x"), []);
  assert.equal(await matchStats("bad id", "x"), null);
});
```

- [ ] **Step 3:** `npm test` → FAIL. **Step 4:** viết các hàm (nhánh `MOCK` đọc `MOCK_RATING`). **Step 5:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 6:** Kiểm tra tay với API thật (không mock) một lần: chạy `node --experimental-transform-types --import ./scripts/ts-hooks.mjs -e` gọi `recentMatches` + `matchStats` cho Messi `s4luxy1od76rihp`, đối chiếu một trận với spec §4.1 (rating 2 chữ số, `minutes_played`).
- [ ] **Step 7:** `git commit -m "feat(rating): uniscore match, stats, heat and shot map data with mock"`

---

### Task 3: Bộ cầu thủ rating trong store + ghi cầu thủ đã xuất hiện trong buổi

**Files:**
- Modify: `lib/store.ts`, `lib/rooms.ts` (`normalizeRoom`, `createRoom`, `startGame`), `lib/games/types.ts`, `lib/games/player.ts`, `lib/games/club.ts` (chỉ chữ ký)
- Test: `tests/store-rating-pack.test.ts`, `tests/player-game.test.ts`, `tests/rooms.test.ts`

**Interfaces:**
- Produces:
  - `interface RatingPackItem { id: string; kind: "rating"; playerId: string; card: PlayerCard; addedAt: number }` trong `lib/store.ts`.
  - `Store.listRatingPack(): Promise<RatingPackItem[]>`; `Store.savePackItem(p: PackItem | RatingPackItem)`; `deletePackItem(id)` giữ nguyên (dùng chung).
  - `Store.listPack()` **chỉ** trả mục không có `kind` (Supabase: `.is("data->>kind", null)` trong truy vấn, trước `limit(500)`; rating: `.eq("data->>kind", "rating")`). MemoryStore lọc tương tự.
  - `RoomRec.shown: string[]` = Uniscore player id đã xuất hiện trong buổi hiện tại. `normalizeRoom` đặt `[]` nếu thiếu; `createRoom` khởi tạo `[]`.
  - `GameDef.pick(used: Set<string>, shown?: Set<string>)`; `GameDef.subject?(s: S): string | null` (player: `s.playerId`).
  - `startGame`: `shown` truyền vào `pick` = `fresh ? [] : room.shown`; khi ghi câu mới: `if (fresh) r.shown = []`, rồi thêm `subject(secret)` nếu có.
  - `playerGame.pick` ưu tiên: (1) chưa trong `used` và `playerId` chưa trong `shown`; (2) `playerId` chưa trong `shown`; (3) cả bộ.

- [ ] **Step 1: Test thất bại.**
  - `tests/store-rating-pack.test.ts`: lưu 1 `PackItem` cũ (không `kind`) và 1 `RatingPackItem`; `listPack()` chỉ có mục cũ, `listRatingPack()` chỉ có mục rating; `deletePackItem` xoá được mục rating.
  - `tests/player-game.test.ts`, thêm: `test("pick skips players already shown this session")`: bộ có `a`(p1), `b`(p2), `used` rỗng, `shown = new Set([p1.id])` → 10 lần đều ra `player:b`; `shown` chứa cả p1, p2 → vẫn trả một mục (không null).
  - `tests/rooms.test.ts`, thêm: `test("legacy room without shown still starts")`: chèn phòng kiểu cũ ở `lobby` không có `shown`, `startGame` chạy, `shown` có `playerId` của câu; `test("shown resets on a fresh session")`: chạy hết chương trình 1 câu, bắt đầu lại → `shown` chỉ còn cầu thủ của câu mới.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** cài đặt theo Interfaces. **Step 4:** `npm test && npm run typecheck` → PASS (test cũ của bộ đề và phòng vẫn xanh).
- [ ] **Step 5:** `git commit -m "feat(rating): separate rating pack in room_pack; rooms remember players shown this session"`

---

### Task 4: Trò `rating` (GameDef) và đăng ký

**Files:**
- Create: `lib/games/rating.ts`
- Modify: `lib/games/types.ts`, `lib/games/index.ts`
- Test: `tests/rating-game.test.ts`

**Interfaces:**
- Consumes: Task 1 (`pickStats`, `roundRating`, `parseGuess`, `ratingScore`, `ratingOk`), Task 2 (data fns, types), Task 3 (`listRatingPack`, `pick(used, shown)`, `subject`).
- Produces:
  - `types.ts`: `InputKind` thêm `"rating-slider"`; `GameDef` thêm `sealed?: boolean` (giấu kết quả tới hết câu) và `scene?(s: S): unknown` (dữ liệu màn chơi công khai, không bao giờ chứa đáp án).
  - `interface RatingScene { player: PlayerCard; match: { id: string; tournament: string; home: { id: string; name: string }; away: { id: string; name: string }; homeScore: number; awayScore: number; at: number; teamId: string }; stats: StatCell[]; map: { type: "heat"; points: HeatPoint[] } | { type: "shot"; shots: Shot[] } | null }`
  - `interface RatingSecret extends RatingScene { rating: number }`
  - `ratingGame: GameDef<RatingSecret>`: `kind "rating"`, `name "Đoán rating"`, `input "rating-slider"`, `labels []`, `turns 1`, `sealed true`.
    - `pick(used, shown)`: bộ rỗng → `throw new Error("Admin chưa soạn bộ cầu thủ cho trò Đoán rating")`. Ưu tiên như `playerGame` (key `rating:<item.id>`). Thử tối đa 3 cầu thủ khác nhau; mỗi cầu thủ: `recentMatches` → lọc `finished && rating != null && !bench` → trộn → thử tối đa 3 trận với `matchStats`, nhận khi `typeof rating === "number"` và `minutes_played >= 30`. Bản đồ: `rand < 1/3` heat, `< 2/3` shot, còn lại null; dữ liệu rỗng → null. `rating = roundRating(stats.rating)`. Không được → `null`. Cho phép truyền `rand` để test (tham số thứ 3 tuỳ chọn hoặc biến module; người làm chọn).
    - `clues → []`, `hints → []`, `hostCells → { cells: [], step: [] }`.
    - `scene(s)` = `s` bỏ `rating`.
    - `answer(s)` = `{ name: s.rating.toFixed(1), sub: \`${s.player.name} · ${home} ${hs}-${as} ${away}\`, img: s.player.img }`.
    - `check(s, raw, _turn, left)`: `parseGuess(raw)` null → `throw new Error("Rating phải từ 3.0 đến 10.0")`; trả `{ rec: { id: g.toFixed(1), left, ok: ratingOk(g, s.rating) }, done: true, score: ratingScore(g, s.rating, left) }`.
    - `subject(s)` = `s.player.id`.
  - `index.ts`: đăng ký `ratingGame`.

- [ ] **Step 1: Test thất bại** `tests/rating-game.test.ts` (mock + MemoryStore), seed bộ rating với Saka + Haaland:
  - `registered`: `GAMES.rating === ratingGame`, `turns 1`, `input "rating-slider"`, `sealed true`; `GAME_KINDS` có `{ kind: "rating", name: "Đoán rating" }`.
  - `pick builds a full question`: 20 lần `pick(new Set())` → key bắt đầu `rating:`; `secret.stats.length === 6`; `secret.rating` trong 3–10 và có ≤ 1 chữ số thập phân; trận được chọn không phải trận `bench` hay trận 20 phút của mock; `JSON.stringify(ratingGame.scene!(secret))` **không** chứa `"rating"`.
  - `map choice`: với `rand` cố định 0.1 → `map.type === "heat"`; 0.5 → `"shot"` (với trận có sút) ; 0.9 → `null`; trận Haaland không sút + 0.5 → `null`.
  - `empty pack throws`: xoá hết mục rating → `pick` reject với message trên.
  - `no usable match → null`: bộ chỉ có một cầu thủ id không có trong mock (`recentMatches` → `[]`) → `null`. (Review Focus 1)
  - `shown/used priority`: bộ Saka + Haaland, `shown = {Saka}` → luôn ra Haaland.
  - `check`: `check(s, "8,4", 1, 30)` với `s.rating = 8.4` → `done true`, `score 1000`, `rec.id "8.4"`, `rec.ok true`; `"2"` → reject "Rating phải từ 3.0 đến 10.0".
- [ ] **Step 2:** FAIL. **Step 3:** cài đặt. **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** `git commit -m "feat(rating): Đoán rating game definition"`

---

### Task 5: Phòng chơi với trò kín (`sealed`) + kết quả cuối câu

**Files:**
- Modify: `lib/rooms.ts` (`roomView`, `MemberView`, `RoomView`)
- Test: `tests/rooms.test.ts`

**Interfaces:**
- Consumes: `GameDef.sealed`, `GameDef.scene` (Task 4).
- Produces:
  - `RoomView.scene?: unknown` = `g.scene(data)` khi có câu (mọi phase có `secret`).
  - `MemberView.guess?: string | null`: chỉ khi `g.sealed && phase === "end"`: `res.guesses[0]?.id ?? null`.
  - Với `g.sealed` và `phase === "turn"`: `answer` không gửi (kể cả người `done`); mọi `MemberView` có `done: false`, `score: 0`, `marks: []`, `answered` = đã có guess; `me` = `{ guesses: guesses đã bỏ `ok`/`left` (chỉ `{ id, left: 0, ok: false }`), score: 0, done: false, answered }`.
  - Hết câu (`end`): như hiện tại (đáp án, điểm, marks, tổng) + `guess`.

- [ ] **Step 1: Test thất bại** trong `tests/rooms.test.ts` (seed bộ rating, chương trình `{ rounds: [{ kind: "rating", count: 1 }, { kind: "player", count: 1 }] }`):
  - `rating question ends when everyone answered`: A, B đoán → `phase "end"`, `total` cộng đúng `score` của mỗi người.
  - `nothing leaks while a rating question runs`: sau khi A đoán, với view của A, B, H: `view.answer === undefined`, `JSON.stringify(view)` không chứa `"rating"` (khoá của secret), mọi member `score 0`, `marks []`, `done false`; A có `answered true`, `me.guesses[0].id` = số A đoán, `me.guesses[0].ok === false`.
  - `end shows each guess, nobody-answered is null`: B không đoán, chủ phòng skip → view có `answer.name` = rating, member A `guess` = số đã đoán, B `guess === null`. (Review Focus 3)
  - `rating then player question never repeats the same player in a session`: bộ rating và bộ đề cầu thủ đều có p1 và bộ đề cầu thủ có thêm p2; ép câu rating ra p1 (bộ rating chỉ có p1) → câu Đoán cầu thủ sau đó luôn là p2 (lặp 5 phòng).
  - `late answer still rejected for rating`: skip rồi đoán → reject `LATE`.
- [ ] **Step 2:** FAIL. **Step 3:** cài đặt trong `roomView`. **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** `git commit -m "feat(rating): sealed results in rooms, per-player guesses at the end"`

---

### Task 6: Admin: API và khung "Bộ cầu thủ · Đoán rating"

**Files:**
- Modify: `app/api/admin/route.ts`, `components/Admin.tsx`
- Test: `tests/admin-rating.test.ts` (gọi thẳng `POST`/`GET` của route với cookie admin; nếu dựng cookie quá rườm thì tách logic thêm/xoá thành hàm trong `lib/ratingPack.ts` và test hàm đó — người làm chọn)

**Interfaces:**
- Consumes: `listRatingPack`, `savePackItem`, `deletePackItem`, `recentMatches`, `getPlayer`, `imageUrl`.
- Produces:
  - `GET /api/admin` trả thêm `ratingPack: { id: string; card: PlayerCard; addedAt: number }[]`.
  - `POST { action: "rating-add", playerId }`: `getPlayer` null → 404 "Không lấy được dữ liệu cầu thủ, thử lại"; đã có → 409 "`<tên>` đã có trong bộ"; `recentMatches` không có trận `finished && rating != null && !bench` → 409 "Cầu thủ này không có trận nào có rating gần đây"; ok → lưu `{ id: "rt" + base36 time + random, kind: "rating", playerId, card: { id, name, team: teamName, img: imageUrl("player", id) }, addedAt }`, trả `state()`.
  - `POST { action: "rating-remove", id }`: chỉ xoá khi `id` là mục rating; trả `state()`.
- UI: card mới ngay dưới "Bộ đề cho phòng chơi": tiêu đề `Bộ cầu thủ · Đoán rating (N)`, lead "Câu đoán rating rút ngẫu nhiên một cầu thủ trong danh sách này, rồi tự chọn một trận gần đây của cầu thủ đó.", ô `Search` (`down`, `icon={false}`, placeholder "Tìm cầu thủ để thêm…") → `run({ action: "rating-add", playerId }, "Đã thêm <tên> vào bộ Đoán rating")`; danh sách dòng `prow` (ảnh, tên, đội, nút ✕ → `rating-remove`).

- [ ] **Step 1: Test thất bại**: thêm Saka → có trong `ratingPack` và **không** có trong `pack`; thêm lại → 409; thêm cầu thủ mock không có trận (ví dụ Mbappé `sybadnlgm0gsdt6`, không có trong `MOCK_RATING`) → 409 "không có trận nào có rating"; `rating-remove` với id mục bộ đề cầu thủ → mục đó vẫn còn.
- [ ] **Step 2:** FAIL. **Step 3:** cài đặt route + UI. **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Kiểm tra tay (dev mock, Task 8 mô tả cách chạy): đăng nhập admin, thêm Saka, Haaland, thấy danh sách; xếp vòng "Đoán rating" trong chương trình.
- [ ] **Step 6:** `git commit -m "feat(rating): admin rating pack"`

---

### Task 7: Giao diện người chơi và chủ phòng

**Files:**
- Create: `components/RatingBoard.tsx`, `components/Pitch.tsx`
- Modify: `components/Live.tsx`, `app/globals.css`
- Test: `npm run typecheck` + kiểm tra trên trình duyệt (Task 8). Logic không tầm thường của UI đã ở `lib/rating.ts` (`closest`).

**Interfaces:**
- Consumes: `RoomView.scene` (ép kiểu `RatingScene`), `MemberView.guess`, `room.answer.name` (rating dạng "8.4"), `closest` (Task 1).
- Produces:
  - `Pitch({ map }: { map: RatingScene["map"] })`: SVG sân nằm ngang (viewBox 0–100 × 0–64 hoặc tương tự). Heat: mỗi điểm một vòng tròn mờ (gradient/opacity, không thư viện). Shot: chấm theo `type` (goal / save hoặc on-target / miss / block / post…, gộp màu: bàn = xanh lá, trúng đích = vàng, còn lại = xám/đỏ) + chú thích nhỏ. **Kiểm hướng tấn công** bằng 2 trận thật ở Task 8 (bàn thắng phải nằm gần khung thành đối phương); lật trục nếu sai, ghi một dòng comment vì sao.
  - `RatingBoard({ room, me?, onGuess? })`: phần đầu (kicker `where(room)`, ảnh + tên cầu thủ + đội, dòng "Giải · dd/mm/yyyy · Home x-y Away" với đội của cầu thủ in đậm), `Pitch` khi có map, lưới 6 ô thông số (3 cột, 2 hàng trên điện thoại).
    - Người chơi, đang chơi, chưa trả lời: số lớn + `input type="range"` min 3 max 10 step 0.1, mặc định 6.5, nút `−0.1` / `+0.1`, nút "Chốt đáp án" → `onGuess(value.toFixed(1))`. Đồng hồ như `Board` (dùng `useTick`, `serverNow`); hết giờ gọi `loadRoom` như `onExpire` của `Board`.
    - Đã trả lời: thanh trượt khoá, "Bạn đoán 8.4 · chờ N người".
    - Hết câu: rating thật thật to; "Bạn đoán X · lệch D · +S điểm" (hoặc "Bạn không trả lời"); dòng "Sát nhất: A đoán 9.9 (lệch 0.1)" (nhiều người: nối tên bằng ", "; `closest` rỗng → không hiện).
    - Chủ phòng: cùng màn nhưng không có thanh trượt; dòng "N/M người đã trả lời"; khi hết câu có rating + dòng sát nhất.
  - `Live.tsx`:
    - Người chơi: `inGame && room.info?.input === "rating-slider"` → render `RatingBoard` thay `Board`; dock: thanh trượt nằm trong `RatingBoard` hoặc dock (người làm chọn, miễn vừa màn hình điện thoại không cuộn nhiều).
    - `HostView`: `room.info?.input === "rating-slider"` và có `scene` → render `RatingBoard` chế độ chủ phòng thay khối đáp án + 6 cột gợi ý; các phần khác (người chơi, chương trình, dock, khoá 4 giây) giữ nguyên.
    - `Players` và `RoomEnd`: với trò rating khi hết câu, dòng phụ của mỗi người là "Đoán X · lệch D · +S" hoặc "Không trả lời" thay cho "Đúng ở lượt…/Không đoán ra"; tiêu đề `RoomEnd` "Rating thật là" thay "Đáp án câu này là"; thêm dòng sát nhất.
    - Không bắn confetti cho trò rating (không có `done` khi đang chơi).

- [ ] **Step 1:** Viết `Pitch.tsx`, `RatingBoard.tsx`, sửa `Live.tsx`, CSS.
- [ ] **Step 2:** `npm run typecheck && npm test` → sạch.
- [ ] **Step 3:** `git commit -m "feat(rating): player and host screens, heat and shot map"`

---

### Task 8: Kiểm tra trên trình duyệt (dev, mock và dữ liệu thật)

**Files:** không đổi code (sửa lỗi phát hiện được thì quay lại task tương ứng, commit riêng).

- [ ] **Step 1: Mock.** `SUPABASE_URL= SUPABASE_SERVICE_ROLE_KEY= NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= UNISCORE_MOCK=1 npx next dev -p 3123`; `GET /api/config` phải có `"memoryStore": true`. Admin login (passcode trong `.env.local`), thêm Saka + Haaland vào bộ rating, `pack-random` cho bộ cầu thủ, lưu chương trình `rating ×2, player ×1`. Chủ phòng qua curl (token riêng), người chơi trong Chrome (cửa sổ điện thoại ~390px):
  - Màn câu hỏi: đủ thông tin trận, 6 ô, bản đồ (thử vài câu để gặp cả heat, shot, không bản đồ), thanh trượt ±0.1, chốt → khoá.
  - Trong lúc chờ: DevTools/Network response của `/api/rooms/<code>` không có rating, không có điểm.
  - Hết câu: rating, lệch, điểm, dòng sát nhất; sheet kết quả; chủ phòng thấy giống.
  - Câu Đoán cầu thủ tiếp theo không ra cầu thủ vừa ở câu rating.
- [ ] **Step 2: Dữ liệu thật (không mock, store trong bộ nhớ).** Chạy dev **không** `UNISCORE_MOCK`, vẫn tắt Supabase; thêm 2–3 cầu thủ thật (Messi, Mahrez…) vào bộ rating; chơi vài câu: thời gian chờ khi bấm "Câu tiếp theo" chấp nhận được (< ~5 s), shot map đúng hướng (bàn gần khung thành đối phương), rating khi hết câu khớp trang uniscore của trận đó.
- [ ] **Step 3:** Báo kết quả cho chủ dự án; push/deploy chỉ khi được bảo.
