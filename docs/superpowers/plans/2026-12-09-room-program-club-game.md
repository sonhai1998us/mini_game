# Room Program + "Đoán CLB" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rooms play an admin-defined program of rounds (game kind + question count) with a running session total, on a shared game shape, and a second game "Đoán CLB".

**Architecture:** Each game is a `GameDef` object in `lib/games/` (pick a random question, clues per reveal count, check an answer). `lib/rooms.ts` stops knowing about players: it stores `{kind, key, data}` as the secret, asks `GAMES[kind]` for everything game-specific, and walks a program snapshot (`step`, `total`). The admin saves one shared program (`room_program` table). The UI reads game info (labels, turns, input kind) from the room view.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Supabase. Tests: Node 24 built-in `node:test` with `--experimental-transform-types` plus a resolve hook (no new dependency).

**Spec:** `docs/superpowers/specs/2026-12-09-room-program-club-game-design.md`

## Global Constraints

- No new dependencies (runtime or dev).
- Answers and unrevealed clues never reach the browser: `roomView` returns only revealed clues; `answer` only to the host or after the question ended / the viewer solved it.
- Tab "Đề đang mở" (`lib/daily.ts`, `components/Daily.tsx`) is unchanged and keeps using `lib/game.ts` directly.
- UI copy in Vietnamese, existing CSS classes (`card`, `prow`, `btn`, `big`, `dock`, `lead`, `mini`…).
- Uniscore calls go through `get()` in `lib/uniscore.ts`; `UNISCORE_MOCK=1` must keep every game playable offline.
- 30 s per turn, `GRACE_MS`, `points()` and the optimistic lock in `mutate()` unchanged.
- Program limits: 1–10 rounds, 1–10 questions each, `kind` must exist in `GAMES`. Default when none saved: `{ rounds: [{ kind: "player", count: 5 }] }`.
- Club pool = `BIG_CLUBS` minus Benfica, Porto, Sporting, Al-Hilal (22 clubs). `BIG_CLUBS` itself stays 26 for the admin's random player picks.
- Work on branch `feat/room-program` (repo is on `main`).

## Review Focus

1. **Rooms already in the DB at deploy** (secret without `kind`, `used` without prefix, no `program`/`step`/`total`, possibly mid-`turn`) must keep playing; an old room in `end` gets "Bắt đầu" (new session). → tests in Task 3.
2. **Admin saves a new program while a room is mid-session** → that room keeps its snapshot until "Chơi lại từ đầu". → test in Task 4.
3. **Pool exhausted** (all 22 clubs or the whole pack already in `used`) → pick falls back to the full pool, never a "no puzzle" error. → tests in Task 2 and Task 5.
4. **Bad or stale answers**: club id outside the 22, an answer already guessed, an answer for an old `game`/`turn`, an old client sending `guessId` → rejected or ignored, never crash or double-score. → tests in Task 3 and Task 5.
5. **People joining/leaving mid-session**: a late joiner's total starts at 0 and their missed turns are padded; a leaver's points don't break ranking. → test in Task 4.

---

## File Structure

| File | Responsibility |
|---|---|
| `scripts/ts-hooks.mjs` (new) | Resolve hook so Node can import `@/…` and extensionless `.ts` paths in tests |
| `tests/*.test.ts` (new) | `node:test` suites, run with `UNISCORE_MOCK=1` and the in-memory store |
| `lib/games/types.ts` (new) | `GameDef`, `AnswerCard`, `Choice`, `Checked`, `GameInfo` |
| `lib/games/player.ts` (new) | Player game wrapped as a `GameDef` (logic stays in `lib/game.ts`) |
| `lib/games/club.ts` (new) | Club game `GameDef` |
| `lib/games/index.ts` (new) | `GAMES` registry, `gameOf()`, `GAME_KINDS` |
| `lib/program.ts` (new) | `Program`, `DEFAULT_PROGRAM`, `validProgram()`, `locate()`, `questionCount()` |
| `lib/mockClubs.ts` (new) | 22 club snapshots for `UNISCORE_MOCK=1` |
| `lib/uniscore.ts` | + `ClubInfo`, `getClub()`, `CLUB_IDS` |
| `lib/store.ts` | `RoomRec` new fields, `getProgram`/`saveProgram` |
| `supabase/schema.sql` | + `room_program` table |
| `lib/rooms.ts` | Generic secret, program walk, totals, legacy normalisation, new `RoomView` |
| `app/api/rooms/[code]/route.ts` | `answer` (+ legacy `guessId`) |
| `app/api/admin/route.ts`, `components/Admin.tsx` | Program editor |
| `components/Board.tsx` | `labels`, `turns` props |
| `components/ClubGrid.tsx` (new) | 22-logo answer grid |
| `components/Live.tsx` | Host program view, progress title, totals, input by `input` kind |

---

### Task 1: Test harness + `GameDef` + player game as a `GameDef`

**Files:**
- Create: `scripts/ts-hooks.mjs` (copy `docs/superpowers/plans/2026-12-09-ts-hooks.mjs`, already verified on Node 24.15), `lib/games/types.ts`, `lib/games/player.ts`, `lib/games/index.ts`, `tests/player-game.test.ts`
- Modify: `package.json` (script `test`)

**Interfaces:**
- Produces (`lib/games/types.ts`):
```ts
export type InputKind = "player-search" | "club-grid";
export interface AnswerCard { name: string; sub: string; img: string }
export interface Choice { id: string; name: string; img: string }
export interface Checked { rec: GuessRec; done: boolean; score: number }
export interface GameInfo { kind: string; name: string; input: InputKind; labels: string[]; turns: number }
export interface GameDef<S = unknown> extends GameInfo {
  pick(used: Set<string>): Promise<{ key: string; secret: S } | null>;
  clues(s: S, revealed: number): (Cell | null)[];
  hints(s: S): string[];
  hostCells(s: S): { cells: Cell[]; step: number[] };   // step[i] = reveal position of column i (0-based)
  answer(s: S): AnswerCard;
  /** raw is never null (timeouts are recorded by rooms). Throws Error with a Vietnamese message for invalid/unknown answers. */
  check(s: S, raw: string, turn: number, leftSec: number): Promise<Checked>;
  choices?(): Choice[];
}
```
- Produces (`lib/games/player.ts`): `export type PlayerSecret = { playerId: string; order: Key[]; snap: Snap; answer: PlayerCard }` (same shape as today's `RoomRec.secret`), `export const playerGame: GameDef<PlayerSecret>` with `kind: "player"`, `name: "Đoán cầu thủ"`, `input: "player-search"`, `labels: LABELS order ["Quốc tịch","Giải","CLB","Vị trí","Tuổi","Số áo"]`, `turns: 5`. Keys are `"player:" + packItem.id`.
- Produces (`lib/games/index.ts`): `GAMES: Record<string, GameDef<any>>`, `gameOf(kind: string): GameDef<any>` (throws `Error("Trò chơi không tồn tại")`), `GAME_KINDS: { kind: string; name: string }[]`.

- [ ] **Step 1: Branch + harness.** `git switch -c feat/room-program`; copy the hook to `scripts/ts-hooks.mjs`; add to `package.json`: `"test": "UNISCORE_MOCK=1 node --experimental-transform-types --no-warnings --import ./scripts/ts-hooks.mjs --test tests/"`.

- [ ] **Step 2: Write failing tests** in `tests/player-game.test.ts` (seed the pack with `store().savePackItem({ id, playerId, order: DEFAULT_ORDER, snap: snapOf(p), answer: cardOf(p), addedAt })` from `MOCK_PLAYERS`):
  - `pick prefers unused`: pack `{a,b}`, `used = {"player:a"}` → `key === "player:b"`.
  - `pick falls back to full pack`: `used = {"player:a","player:b"}` → returns one of them (not null).
  - `pick returns null on empty pack`.
  - `clues match revealedClues`: `clues(s, 2)` deep-equals `revealedClues(s.order, s.snap, 2)`; `hints(s)` equals `revealHint(s.order)`.
  - `check right answer`: `check(s, s.playerId, 1, 30)` → `done === true`, `score === 1000`, `rec.ok === true`.
  - `check wrong answer`: another mock id → `done === false`, `score === 0`, `rec.cells.length === 6`.
  - `check unknown id throws` with message `"Không tìm thấy cầu thủ"`.
  - `hostCells`: `cells.length === 6`, `step[i] === s.order.indexOf(KEYS[i])`.

- [ ] **Step 3: Run** `npm test` → FAIL (modules missing).

- [ ] **Step 4: Implement** `types.ts`, `player.ts` (pick = today's `startGame` selection logic: fresh items first, else whole pack; `check` = `getPlayer` + `guessRecord` + `points`), `index.ts`.

- [ ] **Step 5: Run** `npm test` → PASS; `npm run typecheck` → no errors.

- [ ] **Step 6: Commit** (include the spec and plan docs):
```bash
git add scripts tests lib/games package.json docs/superpowers
git commit -m "feat: game shape (GameDef) and player game on it, node:test harness"
```

---

### Task 2: Program model + storage + admin editor

**Files:**
- Create: `lib/program.ts`, `tests/program.test.ts`
- Modify: `lib/store.ts` (Store interface, MemoryStore, SupabaseStore), `supabase/schema.sql`, `app/api/admin/route.ts`, `components/Admin.tsx`

**Interfaces:**
- Consumes: `GAMES`, `GAME_KINDS` (Task 1).
- Produces (`lib/program.ts`):
```ts
export interface Program { rounds: { kind: string; count: number }[] }
export const DEFAULT_PROGRAM: Program;                 // { rounds: [{ kind: "player", count: 5 }] }
export function validProgram(x: unknown): Program | null;   // null if not 1–10 rounds, count not int 1–10, or unknown kind
export function questionCount(p: Program): number;
export function locate(p: Program, step: number): { round: number; rounds: number; q: number; qs: number; kind: string } | null; // 1-based round/q; null when step out of range
```
- Produces (`Store`): `getProgram(): Promise<Program | null>`, `saveProgram(p: Program): Promise<void>`. Supabase: table `room_program`, row `id = 'main'`, column `data jsonb`.
- Produces (admin API): `GET /api/admin` adds `program: Program` (saved or `DEFAULT_PROGRAM`) and `kinds: GAME_KINDS`. `POST {action:"program-save", program}` → 400 `"Chương trình không hợp lệ"` if `validProgram` fails, else saves and returns state.

- [ ] **Step 1: Write failing tests** `tests/program.test.ts`:
  - `validProgram` accepts `{rounds:[{kind:"player",count:3}]}`; rejects `{rounds:[]}`, 11 rounds, `count: 0`, `count: 11`, `count: 2.5`, `kind: "nope"`, `null`, `"x"`.
  - `questionCount({rounds:[{player,3},{player,2}]}) === 5`.
  - `locate(p, 0)` → `{round:1,rounds:2,q:1,qs:3,kind:"player"}`; `locate(p, 3)` → `{round:2,q:1,qs:2}`; `locate(p, 4)` → `{round:2,q:2}`; `locate(p, 5) === null`.
  - Memory store: `getProgram()` is `null` initially; after `saveProgram(p)` returns a deep-equal copy.

- [ ] **Step 2: Run** `npm test` → FAIL.

- [ ] **Step 3: Implement** `lib/program.ts`, store methods (memory: one field holding a `structuredClone`; Supabase: `upsert({id:"main", data})` / `select("data").eq("id","main").maybeSingle()`), schema:
```sql
-- Round program the admin sets for "Chơi cùng nhau" rooms (one row, id = 'main').
create table if not exists room_program (
  id text primary key,
  data jsonb not null
);
alter table room_program enable row level security;
```
  (Place the `create table` before the grant lines so `grant all … on all tables` covers it.)

- [ ] **Step 4: Run** `npm test` → PASS.

- [ ] **Step 5: Admin API + UI.** In `Admin.tsx` add a card "Chương trình phòng chơi" above "Bộ đề cho phòng chơi": one row per round (`<select>` from `kinds`, number input 1–10, "✕"), "+ Thêm vòng" (max 10), "Lưu chương trình" → `run({ action: "program-save", program }, "Đã lưu chương trình")`. Helper text: "Phòng đang chơi giữ chương trình cũ tới khi chơi lại từ đầu."

- [ ] **Step 6: Verify** `npm run typecheck` clean; `UNISCORE_MOCK=1 npm run dev`, log in at tab Quản lý (passcode from `.env.local`), save a 2-round program, reload → same program shown; saving 0 rounds shows the error.

- [ ] **Step 7: Commit** `git commit -am "feat: admin room program (storage, API, editor)"` (add the new files first).

---

### Task 3: Rooms on `GameDef` (generic secret, legacy rooms, `answer` field)

Behaviour for players must stay identical; this task only re-routes `lib/rooms.ts` through `GAMES` and changes the view/API shape. The program walk comes in Task 4.

**Files:**
- Modify: `lib/store.ts` (`RoomRec`), `lib/rooms.ts`, `app/api/rooms/[code]/route.ts`, `components/Board.tsx`, `components/Live.tsx`
- Create: `tests/rooms.test.ts`

**Interfaces:**
- Consumes: `gameOf`, `GameInfo`, `AnswerCard`, `Choice` (Task 1).
- Produces (`RoomRec` changes): `secret: { kind: string; key: string; data: unknown } | null`; new optional-on-read fields `program: Program | null`, `step: number`, `total: Record<string, number>` (written by Task 4, defaulted here).
- Produces (`lib/rooms.ts`): `normalizeRoom(r: RoomRec): RoomRec` (exported for tests) — sets `used ??= []` and prefixes unprefixed entries with `"player:"`; `program ??= null`, `step ??= 0`, `total ??= {}`; a secret without `kind` becomes `{ kind: "player", key: "", data: <old secret> }`. Called in `mutate()` before `fn`, in `readRoom()` and `roomView()`.
- Produces (`guessInRoom(code, p, game, turn, answer: string | null)`): `answer === null` records a timeout entry like today; otherwise `gameOf(kind).check(...)`; already-guessed check compares `rec.id` with previous `guesses[].id` and throws `"Bạn đã trả lời đáp án này rồi"`.
- Produces (`RoomView` changes): `info: GameInfo | null` (current question's game), `answer?: AnswerCard`, `choices?: Choice[]` (only while `phase === "turn"` and `info.input === "club-grid"`), `host.cells` / `host.step` from `hostCells`, `host.revealed`; remove `host.pack`, `host.packSize`, `host.unused`. Turn count in `advance()` = `gameOf(secret.kind).turns`. Revealed count unchanged: `turn + 1` while playing, all when ended/solved.
- Produces (API): `POST /api/rooms/[code]` body `{ action, game, turn, answer?, guessId? }`; `answer ?? guessId` is passed on; `packId` is ignored.
- Produces (`Board`): props `labels?: string[]` (default `LABELS`), `turns?: number` (default 5) — used for ring segments (`RO / turns`), "Lượt x/{turns}", both label rows and the empty timeout row; `answer?: { name: string; img: string }`.

- [ ] **Step 1: Write failing tests** `tests/rooms.test.ts` (memory store; seed pack as in Task 1; helper creates a room with host `{id:"h"}` and members `a`,`b`):
  - `start + correct guess scores like before`: start, `a` answers `secret.data.playerId` in turn 1 → `res.a.done`, `res.a.score > 0`; `roomView(r, a).answer` set, `roomView(r, b).answer` undefined, `roomView(r, b).clues.filter(Boolean).length === 2`.
  - `duplicate answer rejected`: `a` answers wrong id X in turn 1, host skips, `a` answers X in turn 2 → throws `"Bạn đã trả lời đáp án này rồi"`.
  - `stale game/turn ignored`: answer with `turn: 2` during turn 1 → no guess recorded.
  - `legacy room keeps playing` (Review Focus 1): insert a `RoomRec` shaped like today's (secret `{playerId, order, snap, answer}` without `kind`, `used: ["k1"]`, no `program/step/total`, `phase: "turn"`, `turn: 1`) → `guessInRoom` with the right id marks done; after any mutate, `used` equals `["player:k1"]`.

- [ ] **Step 2: Run** `npm test` → FAIL.

- [ ] **Step 3: Implement** store type, `normalizeRoom`, `startGame` via `gameOf("player").pick(new Set(r.used))` for now (Task 4 replaces the kind with the program's), `guessInRoom`, `advance` turns, `roomView`, route.

- [ ] **Step 4: Run** `npm test` → PASS.

- [ ] **Step 5: UI wiring** in `Live.tsx`: host card uses `room.answer.sub` instead of `.team` and `host.step` instead of `KEYS`/`order`; labels from `room.info.labels`; remove the pack picker list (keep a one-line note "Câu hỏi được rút ngẫu nhiên"); `Board` gets `labels`, `turns` from `room.info`; guess action sends `answer: h.id`; `RoomEnd` uses `answer.sub`.

- [ ] **Step 6: Verify** `npm run typecheck`; `UNISCORE_MOCK=1 npm run dev`, two browser profiles: host creates a room, player joins via link, play one question to the end → same look and scoring as before. Also `curl -X POST` a guess with the old body `{action:"guess", game, turn, guessId}` (player cookie from the browser) → recorded (Review Focus 4, old clients).

- [ ] **Step 7: Commit** `git commit -am "refactor: rooms run games through GameDef; keep legacy rooms playable"` (plus new test file).

---

### Task 4: Program walk + session totals (rooms + UI)

**Files:**
- Modify: `lib/rooms.ts`, `components/Live.tsx`
- Test: `tests/rooms.test.ts`

**Interfaces:**
- Consumes: `Program`, `DEFAULT_PROGRAM`, `locate`, `questionCount` (Task 2); `store().getProgram()`.
- Produces (`startGame(code, p)`; `packId` param removed): a **new session** when `phase === "lobby"`, or `r.program === null`, or `phase === "end"` and the last question is done — snapshot `program = (await getProgram()) ?? DEFAULT_PROGRAM`, `step = 0`, `total = {}`. Otherwise (`phase === "end"`, more questions left) `step += 1`. Then `kind = locate(program, step).kind`, `pick(new Set(used))` **outside** `mutate` (it may fetch), throw `"Không lấy được câu hỏi, thử lại"` (player kind with empty pack: `"Admin chưa soạn bộ đề cho phòng chơi"`) on null; inside `mutate` re-check phase, set secret `{kind, key, data}`, push key to `used`, reset `res`, `turn = 1`.
- Produces (`advance`): when a question ends, `total[id] = (total[id] ?? 0) + res[id].score` for every `res` entry, exactly once per question.
- Produces (`RoomView`): `progress: { round: number; rounds: number; q: number; qs: number; finished: boolean } | null`; `MemberView.total: number`; `host.program: { kind: string; name: string; count: number }[]`. Members sorted by `total` when `finished`, by question `score` otherwise at `end` (today's sort).

- [ ] **Step 1: Write failing tests** (program `{player 2},{player 1}` saved via `saveProgram`; force turns with `skipTurn`):
  - `walks rounds`: start → `progress {round:1,q:1,qs:2}`; finish question, start → `{round:1,q:2}`; finish, start → `{round:2,q:1,rounds:2}`; finish → `progress.finished === true`.
  - `totals add across questions`: `a` solves Q1 (score s1) and Q2 (s2) → `members.a.total === s1 + s2`; `b` never solves → `0`.
  - `restart after finished`: start again → `step 0`, all totals 0, `used` still contains the earlier keys.
  - `snapshot isolation` (Review Focus 2): mid-session `saveProgram({rounds:[{player,5}]})` → `progress.qs` still 2 and `rounds` still 2 until restart; after restart `rounds === 1`, `qs === 5`.
  - `late joiner` (Review Focus 5): `c` joins during Q2 turn 2 → `res.c.guesses.length === 1` (padded), `total.c` absent/0 and view shows 0; `b` leaves → ranking still computed, no throw.
  - `old room in end without program` (Review Focus 1): legacy room with `phase:"end"` → `startGame` starts a new session (`step 0`).

- [ ] **Step 2: Run** `npm test` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.

- [ ] **Step 5: UI.** Host: lobby/end card shows the program list with the current round/question highlighted; dock button text: lobby or `progress === null` (legacy room) `Bắt đầu với N người`, between questions `Câu tiếp theo`, finished `Chơi lại từ đầu`, playing `Chuyển lượt ngay` / `Kết thúc câu` on the last turn. Players: `Board` title `Vòng {round}/{rounds} · Câu {q}/{qs} · {info.name}`; chips and `Players` show question score and `Tổng {total}`; `RoomEnd` heading `Xếp hạng chung cuộc` when `finished`, else the answer card plus `Chờ {host} mở câu tiếp theo.`; ranking lists question score and total.

- [ ] **Step 6: Verify** typecheck; dev run with a 2-round program: walk to the end, check totals and final ranking, restart.

- [ ] **Step 7: Commit** `git commit -am "feat: rooms follow the admin program with session totals"`.

---

### Task 5: Club data + club `GameDef`

**Files:**
- Create: `lib/mockClubs.ts`, `lib/games/club.ts`, `tests/club-game.test.ts`
- Modify: `lib/uniscore.ts`, `lib/games/index.ts`

**Interfaces:**
- Produces (`lib/uniscore.ts`):
```ts
export interface ClubInfo { id: string; name: string; founded: number | null; capacity: number | null; trophies: number | null;
  coachNatId: string; coachNat: string; leagueId: string; leagueName: string; city: string }
export const CLUB_IDS: [string, string][];          // BIG_CLUBS without Benfica, Porto, Sporting, Al-Hilal (22)
export async function getClub(teamId: string): Promise<ClubInfo | null>; // get(`football/team/${id}`, 6 * 3600); mock → MOCK_CLUBS
```
  Field mapping: `foundationDate`, `venue.stadium.capacity`, `generalInformation.totalTrophies`, `manager.country_id`, `manager.nationality`, `tournament.uniqueTournament.{id,name}`, `venue.city.name`; missing → `null` / `""`.
- Produces (`lib/mockClubs.ts`): `MOCK_CLUBS: ClubInfo[]` — the 22 rows in `docs/superpowers/plans/2026-12-09-clubs-snapshot.json` (captured from Uniscore 2026-12-09; header comment says so).
- Produces (`lib/games/club.ts`): `clubGame: GameDef<ClubInfo>` with `kind: "club"`, `name: "Đoán CLB"`, `input: "club-grid"`, `turns: 5`, `labels: ["Thành lập","Sức chứa","Danh hiệu","HLV","Giải","Thành phố"]` (column order = reveal order). Keys `"club:" + id`. Registered in `GAMES`.
  - Cells: founded `text` `"1886"`; capacity `text` `capacity.toLocaleString("vi-VN")` → `"60.704"`; trophies `text`; coach `img: imageUrl("country", coachNatId)`, `round: true`, `label: coachNat`; league `img: imageUrl("competition", leagueId)`, `label: leagueName`; city `text` + `label`. Missing value → `text: "?"`.
  - `clues(s, n)`: first `n` cells, rest `null`. `hints`: index `< 2` → `"Hiện khi bắt đầu"`, else `` `Mở sau lượt sai thứ ${i - 1}` ``. `hostCells.step[i] = i`.
  - `answer`: `{ name, sub: leagueName, img: imageUrl("team", id, "medium") }`.
  - `check`: raw not in `CLUB_IDS` → throw `"CLB không hợp lệ"`; rec `{ id, name, img: imageUrl("team", id), left: round(left,1), ok }`, no `cells`; `ok` → `done`, `score = points(turn, leftSec)`.
  - `pick`: unused ids first, else all; up to 3 tries if `getClub` returns null; null after that.
  - `choices()`: `CLUB_IDS` → `{ id, name, img: imageUrl("team", id) }`.

- [ ] **Step 1: Write failing tests** `tests/club-game.test.ts`:
  - `CLUB_IDS.length === 22` and contains none of `"c9dxsq8oryrr5s2"`, `"jqcfxzpoel7sdt6"`, `"no03wnpogygrah5"`, `"neo1xasoe6zr6iv"`; `BIG_CLUBS.length === 26`.
  - `Arsenal cells`: `clues(arsenal, 6)` texts → `"1886"`, `"60.704"`, `"50"`, label `"ESP"`, label `"Premier League"`, `"London"`; `clues(arsenal, 2)` → 2 cells then 4 `null`.
  - `check right` → `done`, `score === points(1, 30)`; `check Chelsea` → `ok false`, `rec.cells === undefined`; `check "xyz"` throws `"CLB không hợp lệ"`.
  - `pick avoids used` with 21 used → returns the remaining one; `pick with all 22 used` → not null (Review Focus 3).
  - `room plays a club question` (in `tests/rooms.test.ts`): program `[{club,1}]` → `roomView(...).info.input === "club-grid"`, `choices.length === 22`, a correct answer scores.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS, typecheck clean.

- [ ] **Step 5: Commit** `git commit -am "feat: Đoán CLB game (club data, mock snapshot, GameDef)"` (plus new files).

---

### Task 6: Club answer grid + end-to-end check

**Files:**
- Create: `components/ClubGrid.tsx`
- Modify: `components/Live.tsx`, `app/globals.css` (grid styles only)

**Interfaces:**
- Consumes: `RoomView.choices`, `RoomView.info.input` (Tasks 3, 5).
- Produces: `ClubGrid({ choices, exclude, onPick }: { choices: Choice[]; exclude: string[]; onPick: (id: string) => void })` — buttons with logo + short name, `aria-label` = club name, excluded ones dimmed and `disabled`, 4–6 columns responsive, fits in the dock area on a 375 px wide phone (scrollable if taller than ~45 vh).

- [ ] **Step 1: Implement** `ClubGrid`; in `Live.tsx` render it instead of `Search` when `room.info?.input === "club-grid"`, `exclude` = ids of my previous guesses, `onPick` sends `{ action: "guess", game, turn, answer: id }`. Board guess rows for clubs show logo + name with an empty cells row (no comparison).

- [ ] **Step 2: Verify end to end** with `UNISCORE_MOCK=1 npm run dev`, admin program `Vòng 1 · Đoán cầu thủ · 1 câu`, `Vòng 2 · Đoán CLB · 1 câu`; host + 2 players (two browser profiles, one at 375 px):
  - club question shows 2 clues at turn 1, one more per wrong turn, answer card at end;
  - a wrong club becomes disabled in the grid;
  - totals add across the two rounds; final ranking shows; "Chơi lại từ đầu" resets totals;
  - DevTools → Network: the player's `GET /api/rooms/{code}` never contains the unrevealed clue values or the answer before the question ends.
  - `npm test` and `npm run typecheck` pass; `npm run build` succeeds.

- [ ] **Step 3: Commit** `git commit -am "feat: club answer grid in rooms"`.

- [ ] **Step 4: Deploy note** — before deploying, run the new `room_program` block of `supabase/schema.sql` in Supabase SQL Editor.
