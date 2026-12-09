# Phòng chơi theo chương trình + trò "Đoán CLB"

Ngày: 2026-12-09 · Trạng thái: chờ duyệt

## 1. Mục đích

Phòng "Chơi cùng nhau" hiện chỉ có một trò (đoán cầu thủ), chủ phòng chọn đề từng ván và điểm về 0 sau mỗi ván.
Chủ dự án muốn một buổi chơi trong phòng có nhiều chặng, mỗi chặng một trò khác nhau, do **admin quyết định**, và sẽ còn thêm nhiều trò nữa
(đoán rating trong trận, hành trình chuyển nhượng, danh hiệu theo giai đoạn).

Đợt này làm ba việc:
1. **Khuôn trò chơi chung**: mỗi trò là một file riêng theo cùng một giao diện, phần phòng chơi không phải sửa khi thêm trò.
2. **Chương trình theo vòng**: admin soạn danh sách vòng (loại trò + số câu), phòng chơi lần lượt theo đó, có **tổng điểm cộng dồn** cả buổi.
3. **Trò "Đoán CLB"**: trò thứ hai, chạy trên khuôn mới.

## 2. Mục tiêu / Không làm / Không được xảy ra

**Mục tiêu**
- Admin soạn: `Vòng 1 · Đoán cầu thủ · 3 câu`, `Vòng 2 · Đoán CLB · 2 câu`, … Mọi phòng dùng chung chương trình này.
- Chủ phòng chỉ bấm "Bắt đầu" / "Câu tiếp theo"; phòng tự chuyển vòng.
- Người chơi thấy "Vòng 2/3 · Câu 1/2 · Đoán CLB", điểm câu này và tổng điểm cả buổi; hết chương trình có bảng xếp hạng chung cuộc.
- Trò đoán cầu thủ trong phòng chơi y như hiện tại (5 lượt × 30 giây, 2 gợi ý đầu + 1 mỗi lượt sai, so sánh màu/mũi tên).
- Thêm một trò mới về sau = thêm một file trò + một dòng đăng ký, không sửa `lib/rooms.ts`.

**Không làm đợt này**
- Ba trò đoán rating / chuyển nhượng / danh hiệu (mỗi trò sẽ bàn riêng; xem §8 về dữ liệu đã kiểm tra).
- Admin chỉ định câu cụ thể cho từng vòng (câu được rút ngẫu nhiên; xem §4).
- Nhiều trò chạy song song trong một phòng.
- Bảng xếp hạng xuyên phòng, lưu lịch sử buổi chơi.
- Đổi tab "Đề đang mở" (Daily): giữ nguyên, vẫn dùng thẳng luật trong `lib/game.ts`.

**Không được xảy ra**
- Trình duyệt nhận được đáp án hoặc gợi ý chưa lật (giữ nguyên nguyên tắc hiện tại: đáp án và đồng hồ chỉ ở server).
- Admin sửa chương trình làm hỏng một phòng đang chơi.
- Tab "Đề đang mở" hoặc phòng đang tồn tại trong DB bị lỗi sau khi deploy.

## 3. Các hướng đã cân nhắc

| Hướng | Mô tả | Đánh đổi | Kết quả |
|---|---|---|---|
| **1. Chương trình = loại trò + số câu** | Câu đoán cầu thủ rút ngẫu nhiên từ bộ đề cầu thủ admin đang soạn; câu đoán CLB rút ngẫu nhiên từ 22 CLB | Ít việc, mỗi trò mới chỉ cần biết tự rút đề. Admin không chỉ định được câu cụ thể | **Đã chọn**: hợp với kế hoạch có nhiều trò |
| 2. Chương trình ghi từng câu cụ thể | Admin chọn từng câu cho từng vòng | Kiểm soát hoàn toàn, nhưng mỗi trò mới đều phải làm giao diện chọn câu trong Quản lý | Bỏ |
| Trò CLB, hướng B (so sánh kiểu Wordle) | Mỗi lần đoán sai hiện ↑↓ / màu cho từng cột | Suy luận được, nhưng chủ dự án chọn A | Bỏ |
| **Trò CLB, hướng A (lật gợi ý)** | Mỗi lượt sai lật thêm một gợi ý; đoán chỉ báo đúng/sai | Đơn giản, giống nhịp trò cầu thủ | **Đã chọn** |
| Chủ phòng chọn loại trò mỗi ván | Không có chương trình | Chủ dự án muốn admin quyết định | Bỏ |
| Nhiều trò song song trong một phòng | | Một phòng chỉ có một đồng hồ/lượt chung | Bỏ |

## 4. Thiết kế

### 4.1 Khuôn trò chơi (`lib/games/`)

Mỗi trò là một object theo giao diện chung (tên gọi gợi ý, builder tự đặt):

```ts
interface GameDef<S> {
  kind: string;                 // "player" | "club" | sau này "rating"...
  name: string;                 // "Đoán cầu thủ"
  turns: number;                // 5 (trò rating sau này: 1)
  input: "player-search" | "club-grid";   // kiểu ô trả lời; sau này thêm "number"
  labels: string[];             // tên các cột gợi ý
  /** Rút một câu ngẫu nhiên, tránh các key trong `used`. null nếu không rút được. */
  pick(used: Set<string>): Promise<{ key: string; secret: S } | null>;
  /** Gợi ý theo cột, null ở cột chưa lật. `revealed` = số gợi ý người chơi đang thấy. */
  clues(secret: S, revealed: number): (Cell | null)[];
  hints(secret: S): string[];   // tooltip "?" của cột chưa lật
  hostCells(secret: S): { cells: Cell[]; step: number[] };  // chủ phòng xem hết, kèm lượt lật của từng cột
  answer(secret: S): { name: string; sub: string; img: string };
  /** Chấm một câu trả lời (raw = id cầu thủ/CLB, sau này có thể là số). */
  check(secret: S, raw: string | null, turn: number, leftSec: number): Promise<{ rec: GuessRec; done: boolean; score: number }>;
}
```

- Danh sách đăng ký: `GAMES: Record<kind, GameDef>`; tên + `kind` cũng là lựa chọn trong ô "loại trò" của admin.
- **Trò cầu thủ** (`lib/games/player.ts`): bọc lại logic hiện có (`revealedClues`, `revealHint`, `guessRecord`, `points`, `cell` trong `lib/game.ts`). `pick` rút từ bộ đề `room_pack`, ưu tiên câu chưa ra trong phòng, hết thì rút lại trong toàn bộ (giống `startGame` hiện tại). Hành vi phải giống hệt hiện tại.
- **Trò CLB** (`lib/games/club.ts`): §4.4.
- `GuessRec.cells` đã là optional, `Cell` đã đủ để hiển thị ảnh/chữ, nên trò CLB dùng lại được `Cell`/`GuessRec`.

### 4.2 Chương trình (admin soạn)

```ts
interface Program { rounds: { kind: string; count: number }[] }
```
- Lưu một bản duy nhất, dùng chung cho mọi phòng. Thêm vào `Store`: `getProgram()` / `saveProgram()`; Supabase: bảng mới `room_program (id text pk, data jsonb)` với một dòng `id = 'main'`, RLS bật, không policy (giống các bảng khác). Thêm câu `create table if not exists …` vào `supabase/schema.sql`. **Phải chạy lại SQL trên Supabase trước khi deploy.**
- Ràng buộc khi lưu: 1–10 vòng, mỗi vòng 1–10 câu, `kind` phải có trong `GAMES`.
- Chưa có chương trình nào: dùng mặc định `[{ kind: "player", count: 5 }]` (*quyết định của người viết*: để phòng vẫn chơi được như hiện nay ngay sau deploy).
- **Phòng chụp lại chương trình lúc bấm "Bắt đầu"** và dùng bản đó tới hết buổi; admin sửa chương trình chỉ ảnh hưởng buổi sau.

### 4.3 Phòng chơi (`lib/rooms.ts`, `lib/store.ts`)

Thêm vào `RoomRec`:
```ts
program: Program | null;      // bản chụp lúc bắt đầu buổi
step: number;                 // số thứ tự câu hiện tại trong cả chương trình (0-based), tính ra được vòng/câu
total: Record<string, number>;// tổng điểm cả buổi theo id người chơi
secret: { kind: string; key: string; data: unknown } | null;  // thay cho secret riêng của trò cầu thủ
```
- `used` giữ nguyên, lưu `key` của câu đã ra. Key có tiền tố theo trò (`player:<packItemId>`, `club:<teamId>`) để không đụng nhau.
- **Phòng cũ trong DB** (không có các trường mới, `secret` kiểu cũ): đọc vào thì coi như `program = null, step = 0, total = {}`; `secret` không có `kind` coi là trò cầu thủ. Không được ném lỗi.
- Luồng:
  - `lobby` → chủ phòng bấm **Bắt đầu**: chụp chương trình, `step = 0`, `total = {}`, rút câu đầu → `turn`.
  - Hết câu (mọi người xong/hết lượt) → `end`; cộng `score` câu vào `total`.
  - Chủ phòng bấm **Câu tiếp theo**: `step + 1`, rút câu theo `kind` của vòng tương ứng → `turn`.
  - Câu cuối cùng xong → `end` và view báo `finished = true`; nút của chủ phòng thành **Chơi lại từ đầu** (về `step = 0`, `total = {}`, chụp lại chương trình, giữ `used` để tránh lặp đề).
- Số lượt mỗi câu = `GAMES[kind].turns`; thay hằng `TURNS` trong `advance()` bằng giá trị này. Đồng hồ 30 giây, `GRACE_MS`, cơ chế khoá lạc quan `mutate()` giữ nguyên.
- `pick` trả về null (bộ đề trống, Uniscore lỗi) → báo lỗi cho chủ phòng như hiện tại ("Admin chưa soạn bộ đề…" / "Không lấy được dữ liệu, thử lại"), phòng giữ nguyên trạng thái.
- Người vào giữa buổi: tổng điểm bắt đầu từ 0 (cách vào giữa câu như hiện tại giữ nguyên).
- Bỏ phần chủ phòng chọn câu cụ thể từ bộ đề (`packId` trong action `start`); câu luôn rút ngẫu nhiên.
- `RoomView` thêm: `game: { kind, name, input, labels }`, `progress: { round, rounds, q, qs, finished }`, `total` theo từng member; `clues`/`hints`/`answer`/`host.cells` lấy từ `GameDef`. `host.pack` bỏ, thay bằng bản tóm tắt chương trình.
- Action `guess` nhận `answer: string | null` thay cho `guessId` (trò cầu thủ: id cầu thủ; trò CLB: id CLB). Kiểm tra câu trả lời đã đoán rồi (giống hiện tại).

### 4.4 Trò "Đoán CLB" (`lib/games/club.ts`, `lib/uniscore.ts`)

- **Đáp án**: một trong 22 CLB = `BIG_CLUBS` bỏ Benfica, Porto, Sporting, Al-Hilal. `BIG_CLUBS` giữ nguyên 26 đội cho tính năng "Thêm ngẫu nhiên" cầu thủ của admin.
- **Dữ liệu**: hàm mới `getClub(teamId)` gọi `football/team/{id}` (cache 6 giờ), lấy:

| Cột | Trường API | Hiển thị |
|---|---|---|
| Năm thành lập | `foundationDate` | `1886` |
| Sức chứa sân | `venue.stadium.capacity` | `60.704` |
| Số danh hiệu | `generalInformation.totalTrophies` | `50` |
| HLV (quốc tịch) | `manager.country_id`, `manager.nationality` | cờ (ảnh `country`) + tên nước |
| Giải đấu | `tournament.uniqueTournament` | logo giải + tên |
| Thành phố | `venue.city.name` | `London` |

  Snapshot được chụp lúc rút câu và lưu trong `secret`, nên đổi HLV giữa ván không ảnh hưởng.
- **Thứ tự lật cố định**: Năm thành lập, Sức chứa (hiện từ đầu) → Số danh hiệu → Quốc tịch HLV → Giải đấu → Thành phố. 5 lượt × 30 giây.
- **Trả lời**: lưới 22 logo; CLB đã đoán sai bị mờ và không bấm được. Server chỉ nhận id nằm trong 22 CLB.
- **Chấm**: đúng → `done`, điểm = `points(turn, leftSec)` như trò cầu thủ; sai → một dòng đoán gồm logo + tên CLB, không có cột so sánh.
- Kết thúc câu: hiện logo + tên CLB đáp án.

### 4.5 Giao diện

- **Quản lý** (`components/Admin.tsx`, `app/api/admin/route.ts`): khung mới "Chương trình phòng chơi" phía trên "Bộ đề cho phòng chơi": mỗi vòng một dòng (chọn loại trò, số câu, xoá), nút "+ Thêm vòng", nút "Lưu". Action mới `program-save`; `GET` trả thêm `program`. Bộ đề cầu thủ giữ nguyên.
- **Chủ phòng** (`HostView` trong `components/Live.tsx`): thay phần chọn đề bằng tóm tắt chương trình, đánh dấu vòng/câu hiện tại. Thẻ đáp án và các ô gợi ý dùng `answer`/`host.cells` chung. Nút dock: "Bắt đầu với N người" / "Chuyển lượt ngay" / "Câu tiếp theo" / "Chơi lại từ đầu".
- **Người chơi**:
  - `Board` nhận thêm prop `labels` (mặc định `LABELS` hiện tại) để dùng cho cả trò CLB; tiêu đề hiện "Vòng x/y · Câu a/b · <tên trò>".
  - Ô trả lời theo `game.input`: `player-search` → `Search` như cũ; `club-grid` → component mới lưới logo.
  - Danh sách người chơi và bảng xếp hạng cuối câu có cả điểm câu và **tổng**; khi `finished` hiện "Xếp hạng chung cuộc" theo tổng.
- Mockup (người chơi, trò CLB):
```
┌ Vòng 2/3 · Câu 1/2 · Đoán CLB ─── 0:24 ┐
│ Thành lập  Sân     Danh hiệu  HLV  Giải  TP │
│   1886    60.704      50      🇪🇸    ?    ?  │
├────────────────────────────────────────────┤
│ ✗ Chelsea                                  │
├────────────────────────────────────────────┤
│ [ARS][MCI][LIV][░CHE░][MUN][TOT] …         │
└────────────────────────────────────────────┘
```

### 4.6 Quyết định của người viết (sau khi kiểm tra bản thiết kế)

- **Hết câu để rút**: `pick` của mọi trò ưu tiên câu chưa ra; hết thì rút lại trong toàn bộ (trò CLB sau 22 câu cũng vậy), giống trò cầu thủ hiện nay. Không bao giờ báo "hết đề" chỉ vì `used` đầy.
- **`used` kiểu cũ**: mục không có tiền tố (phòng tạo trước khi deploy) coi là key của trò cầu thủ.
- **Phòng cũ đang ở `end` mà chưa có chương trình**: chủ phòng thấy nút "Bắt đầu" (bắt đầu buổi mới), không phải "Câu tiếp theo".
- **Tên trường**: `RoomView.game` vẫn là bộ đếm câu mà client gửi lại khi đoán/chuyển lượt; thông tin trò đặt ở trường khác (ví dụ `kind`/`gameInfo`).
- **Số lượt trong `Board`**: vòng đồng hồ 5 đoạn, chữ "Lượt x/5", các nhãn cột (cả hàng gợi ý lẫn tiêu đề danh sách đoán) đều lấy từ `GameDef` (`turns`, `labels`) thay vì hằng số.
- **Trình duyệt cũ trong lúc deploy**: server nhận cả `guessId` (cũ) lẫn `answer` (mới); `packId` cũ bị bỏ qua, không báo lỗi.

## 5. Ràng buộc

- Next.js 15 App Router, React 19, Supabase; không thêm dependency.
- Mọi đọc/ghi qua API route; đáp án chỉ ở server (`roomView` chỉ trả gợi ý đã lật, đáp án chỉ cho chủ phòng hoặc khi câu đã xong).
- Header gọi Uniscore như `get()` hiện có trong `lib/uniscore.ts`.
- Chế độ `UNISCORE_MOCK=1` (dev offline) phải vẫn chạy được trò CLB.
- Giao diện, văn bản tiếng Việt, theo style hiện có (`globals.css`, các class `card`, `prow`, `btn`, `dock`…).

## 6. Để người làm tự quyết

- Tên file, tên hàm, cách chia component.
- Dữ liệu mock cho trò CLB (vài CLB trong `MOCK_PLAYERS`, hằng số cứng là đủ).
- Tên nước tiếng Việt của HLV: tra từ `manager.nationality` (mã 3 chữ) hoặc cách khác; thiếu thì hiện mã.
- CLB thiếu dữ liệu một cột: hiện "?"; có nên bỏ qua CLB thiếu nhiều cột khi rút đề hay không.
- Kiểm tra tự động: repo chưa có test. Thêm một script kiểm tra nhỏ bằng `assert` cho phần chuyển vòng/câu, cộng tổng điểm, đọc phòng kiểu cũ (Node 24 chạy thẳng được file `.ts`), và chạy `npm run typecheck`.

## 7. Thứ tự gợi ý

1. Khuôn `GameDef` + chuyển trò cầu thủ sang khuôn, phòng vẫn chơi y như cũ.
2. Chương trình + tổng điểm (store, schema, rooms, admin).
3. Trò CLB (dữ liệu, `GameDef`, lưới logo).

## 8. Ghi chú cho các trò sau (đã kiểm tra dữ liệu ngày 2026-12-09)

- Danh hiệu CLB theo mùa: `football/team/{id}/honors/by-competition`.
- Danh hiệu cầu thủ theo từng CLB/đội tuyển, kèm năm: `football/player/{id}/team-honors`; giải cá nhân: `football/player/{id}/individual-awards`.
- Hành trình chuyển nhượng: `football/player/{id}/transfer-history` (có đội trẻ, cho mượn, cần lọc).
- Rating trong trận: chưa kiểm tra.
- Cầu thủ trẻ có rất ít danh hiệu: cần lọc khi soạn đề.
