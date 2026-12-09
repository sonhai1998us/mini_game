# Trò "Đoán rating" cho phòng chơi

Ngày: 2026-12-09. Trạng thái: chờ chủ dự án duyệt.

## 1. Mục đích

Thêm trò thứ ba vào phòng "Chơi cùng nhau", chạy trong chương trình vòng do admin soạn (xem `2026-12-09-room-program-club-game-design.md`). Đây là trò đầu tiên trong danh sách các trò đã hẹn trước đó (rating trong trận, hành trình chuyển nhượng, danh hiệu theo giai đoạn).

Người chơi thấy **một cầu thủ trong một trận có thật gần đây**: biết cầu thủ là ai và trận đó ra sao, chỉ không biết điểm rating. Mỗi người đoán **một con số** trong 30 giây. Đoán càng sát càng nhiều điểm. Hết câu, cả phòng xem rating thật và ai đoán sát nhất. Trò này khác hẳn hai trò đoán tên hiện có, và màn công bố ai đoán sát nhất là lúc vui nhất khi chơi chung.

## 2. Mục tiêu / không làm / không được xảy ra

**Mục tiêu**
- Admin soạn một **bộ cầu thủ riêng** cho trò này trong trang Quản lý (chỉ chọn cầu thủ), xếp vòng "Đoán rating" vào chương trình như hai trò kia.
- Khi câu bắt đầu, hệ thống **tự rút ngẫu nhiên**: một trận gần đây của cầu thủ đó, 6 ô thông số của cầu thủ trong trận, và có thể kèm heat map hoặc shot map.
- Trả lời bằng thanh trượt 3.0–10.0 (bước 0.1), 1 lượt, 30 giây; điểm theo độ lệch.

**Không làm (lần này)**
- Admin chọn trận cụ thể (đã quyết: hệ thống rút trận).
- Nút "Thêm ngẫu nhiên" cho bộ cầu thủ rating.
- Đưa trò này vào tab "Đề đang mở" (Daily).
- Trò nhiều lượt kiểu "cao hơn / thấp hơn" (đã cân nhắc, bỏ).

**Không được xảy ra**
- Trình duyệt (kể cả của chủ phòng) nhận được rating thật trước khi câu kết thúc. Thông số, bản đồ, tỉ số được phép hiện.
- Bộ cầu thủ rating lẫn vào bộ đề "Đoán cầu thủ" hoặc ngược lại.
- Phòng đang có trong DB, bộ đề cầu thủ hiện có, hoặc hai trò hiện có bị lỗi sau khi deploy.
- Phải chạy thêm lệnh SQL trên Supabase.

## 3. Các hướng đã cân nhắc

| Hướng | Mô tả | Đánh đổi | Kết quả |
|---|---|---|---|
| **A. 1 lượt, đoán số, điểm theo độ lệch** | Kéo thanh trượt, ai sát nhất nhiều điểm nhất | Khác hai trò kia, hồi hộp lúc công bố; tốn công nhất vì cần màn chơi và ô nhập số riêng | **Đã chọn** |
| B. 3 lượt "cao hơn / thấp hơn" | Mỗi lần sai báo ↑/↓ | Giống nhịp hai trò kia nhưng thành chia đôi khoảng, nhanh nhàm | Bỏ |
| C. "Ai rating cao nhất trận?" | Chọn 1 trong 4 cầu thủ | Dễ làm (giống lưới CLB) nhưng thành đoán may 1/4 | Bỏ |
| **Admin chọn cầu thủ, hệ thống rút trận** | | Đỡ việc admin, mỗi lần chơi ra trận khác | **Đã chọn** (thay cho admin chọn cả trận) |
| **Bộ cầu thủ tách riêng** | | Admin chọn cầu thủ hợp trò này | **Đã chọn** (thay cho dùng chung bộ đề Đoán cầu thủ) |
| **Cùng cầu thủ ở cả hai bộ: không rút chéo trong buổi** | Cầu thủ đã xuất hiện ở trò này thì trò kia không rút nữa trong buổi đó | Admin thêm thoải mái; phải sửa thêm phần rút đề của trò Đoán cầu thủ | **Đã chọn** (thay cho cấm trùng lúc thêm, hoặc chấp nhận lộ đáp án) |
| Hiện thông số: rút từ toàn bộ 48 trường | | Nhiều trường trùng hoặc gần như luôn 0, câu dễ ra toàn ô 0 | Bỏ; thay bằng danh mục ô ghép (§4.3) |

## 4. Thiết kế

### 4.1 Dữ liệu Uniscore (đã kiểm tra ngày 2026-12-09)

Header gọi API như `get()` hiện có trong `lib/uniscore.ts`.

| Mục đích | Endpoint | Ghi chú |
|---|---|---|
| Các trận gần đây | `football/player/{pid}/events/last/0` | ~30 trận. `data.events[]` (id, giải `tournament.name`, `homeTeam`/`awayTeam` {id, name}, `homeScore.display`/`awayScore.display`, `startTimestamp`, `status.type`). `data.statisticsMap[eventId].rating` (làm tròn 1 chữ số). `data.onBenchMap[eventId]` = ngồi dự bị. `data.playedForTeamMap[eventId]` = id đội cầu thủ đá cho. |
| Thông số trận | `football/event/{eid}/player/{pid}/statistics/arrangement` | `data.statistics.{match_stat, attacking_stat, passing_stat, defending_stat, other_stat, more_stat}`, tổng 49 trường. `match_stat.rating` có 2 chữ số (7.05, 6.59). `match_stat.minutes_played`. |
| Heat map | `football/event/{eid}/player/{pid}/heatmap` | `data.heatmap[]` = {x, y} thang 0–100, ~50–80 điểm. |
| Shot map | `football/event/{eid}/player/{pid}/shotmap` | `data.shotmap[]` = {`playerCoordinates` {x,y}, `shotType` (goal/save/miss/block/post…), `xg`, `time`}. Không sút thì rỗng. |

Đã thử với Messi (World Cup, MLS) và Mahrez (AFC Champions League, giải Qatar): trận nào có rating cũng có thông số, heat map; shot map có khi cầu thủ có sút. Trong một mẫu, `statistics.sport_event_id` khác `eid` đã hỏi nhưng số liệu vẫn đúng trận (Messi 3 bàn trận 3-0), nên không dùng trường đó để đối chiếu.

**Rating đáp án** = `match_stat.rating` của `arrangement`, làm tròn **nửa lên** 1 chữ số (7.05 → 7.1, 6.59 → 6.6). Giới hạn trong 3.0–10.0.

### 4.2 Rút câu (`pick`)

1. Lấy bộ cầu thủ rating; ưu tiên cầu thủ chưa ra trong phòng (`used` key `rating:<packItemId>`), hết thì rút lại toàn bộ (giống hai trò kia). Bộ trống → lỗi "Admin chưa soạn bộ cầu thủ cho trò Đoán rating".
2. Gọi `events/last/0`, lọc trận: đã kết thúc, có `statisticsMap.rating`, không nằm trong `onBenchMap`. Trộn ngẫu nhiên.
3. Lần lượt thử tối đa 3 trận: gọi `arrangement`; nhận trận nếu có rating và `minutes_played >= 30`. Không trận nào đạt → thử cầu thủ khác trong bộ (tối đa 3 cầu thủ), rồi mới báo "Không lấy được câu hỏi, thử lại".
4. Rút bản đồ: 1/3 heat map, 1/3 shot map, 1/3 không có. Gọi endpoint tương ứng; heat map rỗng hoặc shot map rỗng (cầu thủ không sút) → không có bản đồ, không thử loại kia.
5. Rút 6 ô thông số (§4.3).
6. Chụp mọi thứ vào `secret` (cầu thủ, trận, đội cầu thủ đá cho, 6 ô, bản đồ, rating). Câu không gọi Uniscore thêm sau khi rút.

**Không lộ đáp án chéo giữa hai trò** (chủ dự án chọn): admin được thêm cùng một cầu thủ vào cả hai bộ. Trong **một buổi** (từ lúc bấm Bắt đầu hoặc Chơi lại từ đầu tới hết chương trình), cầu thủ đã xuất hiện ở trò này thì trò kia không rút nữa:
- Phòng ghi lại id cầu thủ (`playerId` của Uniscore, không phải id mục bộ đề) của mọi câu Đoán cầu thủ và Đoán rating đã ra trong buổi; danh sách này xoá khi bắt đầu buổi mới. Phòng cũ trong DB không có danh sách này thì coi là rỗng. Cách lưu do người làm chọn (trường mới trong `RoomRec` hoặc key riêng trong `used`).
- `pick` của **cả hai** trò rút theo thứ tự ưu tiên: (1) chưa ra trong phòng và chưa xuất hiện trong buổi; (2) chưa xuất hiện trong buổi; (3) bất kỳ (bộ quá nhỏ, chấp nhận lặp còn hơn báo lỗi).
- Test: buổi có vòng rating ra cầu thủ X rồi tới vòng Đoán cầu thủ, với bộ có cả X và cầu thủ khác, thì không ra X; buổi mới thì X lại được rút.

`pick` có thể gọi 3–6 request (mỗi cái timeout 8 giây như `get()`); bấm "Câu tiếp theo" có thể chờ vài giây. Chấp nhận được; nút của chủ phòng đã có trạng thái bận.

### 4.3 Danh mục ô thông số

Mỗi ô tính là **1 ô** trong 6 ô được rút, kể cả ô ghép từ hai trường. Rút ngẫu nhiên, **ưu tiên ô có giá trị khác 0**; chỉ khi không đủ 6 ô khác 0 mới bù ô bằng 0. Ô thiếu dữ liệu (trường không có) không được rút. Phần lớn dữ liệu là số đếm nên không có ô "phần trăm".

| # | Ô | Trường | Hiển thị mẫu |
|---|---|---|---|
| 1 | Phút thi đấu | `minutes_played` | 80 phút |
| 2 | Bàn thắng | `goals` | 3 bàn |
| 3 | Kiến tạo | `assists` | 1 kiến tạo |
| 4 | xG | `xg` | xG 0.57 |
| 5 | Sút trúng đích | `shots_on_target` / `shots` | 4/6 cú sút trúng đích |
| 6 | Sút bị chặn | `blocked_shots` | 1 cú sút bị chặn |
| 7 | Việt vị | `offsides` | 1 lần việt vị |
| 8 | Chuyền chính xác | `passes_accuracy` / `passes` | 30/37 đường chuyền chính xác |
| 9 | Chuyền tạo cơ hội | `key_passes` | 2 đường chuyền tạo cơ hội |
| 10 | Tạt bóng chính xác | `crosses_accuracy` / `crosses` | 1/3 quả tạt chính xác |
| 11 | Chuyền dài chính xác | `long_balls_accuracy` / `long_balls` | 2/4 đường chuyền dài |
| 12 | Tắc bóng thành công | `tackles_won` / `tackles` | 2/2 tắc bóng thành công |
| 13 | Cắt bóng | `interceptions` | 3 lần cắt bóng |
| 14 | Phá bóng | `clearances` | 1 lần phá bóng |
| 15 | Chặn bóng | `blocks` | 1 lần chặn bóng |
| 16 | Thu hồi bóng | `recoveries` | 3 lần thu hồi bóng |
| 17 | Tranh chấp thắng | `duels_won` ("3/8") | 3/8 pha tranh chấp thắng |
| 18 | Không chiến thắng | `aerial_duels_won` ("a/b") | 2/5 pha không chiến thắng |
| 19 | Cơ hội lớn tạo ra | `big_chances` | 1 cơ hội lớn tạo ra |
| 20 | Bỏ lỡ cơ hội lớn | `big_chances_missed` | bỏ lỡ 2 cơ hội lớn |
| 21 | Rê bóng thành công | `dribble_succ` / `dribble` | 1/2 lần rê bóng thành công |
| 22 | Mất bóng | `poss_losts` | mất bóng 15 lần |
| 23 | Bị cướp bóng | `dispossessed` | bị cướp bóng 2 lần |
| 24 | Phạm lỗi | `fouls` | 1 lần phạm lỗi |
| 25 | Bị phạm lỗi | `was_fouled` | bị phạm lỗi 1 lần |
| 26 | Thẻ phạt | `yellow_cards`, `red_cards` | 1 thẻ vàng / 1 thẻ đỏ / không thẻ |
| 27 | Phạt đền | `penalty_goals` / `penalty` | ghi 1/1 quả phạt đền |
| 28 | Đá phạt | `freekick_goals` / `freekicks` | 0/1 quả đá phạt thành bàn |
| 29 | Sút trúng cột | `hit_woodwork` | 1 lần trúng cột dọc |
| 30 | Sai lầm dẫn tới bàn thua | `error_lead_to_goal` | 1 sai lầm dẫn tới bàn thua |
| 31 | Phản lưới nhà | `own_goals` | 1 bàn phản lưới |

Không dùng: `rating` (đáp án), `starts`, `tackles_succ` (trùng 12), `yellow2red_cards`, `counter_attacks`, `counter_attack_shots`, `counter_attack_goals`, `shots_ibox`, `shots_obox` (mẫu thử ra 0 dù có 6 cú sút, không đáng tin).

Ô "khác 0" với ô ghép: tử số hoặc mẫu số khác 0 (ví dụ 0/3 quả tạt vẫn là ô có nghĩa). Ô "Thẻ phạt" tính là 0 khi không có thẻ.

### 4.4 Chấm điểm

- Server nhận `answer` là chuỗi số; parse, làm tròn về 0.1, ngoài khoảng 3.0–10.0 hoặc không phải số → lỗi "Rating phải từ 3.0 đến 10.0".
- `diff = |đoán − rating|` (sau làm tròn).
- `điểm = round(1000 × max(0, 1 − diff / 2) × (0.5 + 0.5 × giâyCònLại / 30))`. Lệch 0 trả lời ngay = 1000; lệch ≥ 2.0 = 0.
- `ok` (đánh dấu xanh) khi `diff <= 0.1`.
- Mỗi người trả lời 1 lần; trả lời xong là `done` cho câu đó. Hết 30 giây không trả lời = 0 điểm. Câu có `turns = 1` nên kết thúc khi mọi người đã trả lời hoặc hết giờ (cơ chế `advance()` hiện có).
- Các luật chung giữ nguyên: câu trả lời tới sau khi lượt đã qua bị từ chối kèm thông báo; điểm câu cộng vào tổng cả buổi.

### 4.5 Bộ cầu thủ rating (lưu trữ, admin)

- Lưu chung bảng `room_pack` (cột `data jsonb`), phân biệt bằng trường trong `data`, ví dụ `data.kind = "rating"`. Mục không có `kind` là của trò Đoán cầu thủ (toàn bộ dữ liệu hiện có).
- Mọi chỗ đang đọc bộ đề cầu thủ (trò Đoán cầu thủ `pick`, trang Quản lý, `pack-random` kiểm tra trùng) **phải lọc bỏ** mục rating. Store trong bộ nhớ (dev) làm tương tự.
- Mục rating lưu: id, `playerId`, thẻ cầu thủ (tên, đội, ảnh) để hiện danh sách, thời điểm thêm.
- **Trang Quản lý**: khung mới "Bộ cầu thủ · Đoán rating" ngay dưới bộ đề hiện có: ô tìm cầu thủ (dùng `Search`), danh sách cầu thủ đã thêm (ảnh, tên, đội, nút xoá). Khi thêm, server gọi `events/last/0` kiểm tra cầu thủ có ít nhất một trận có rating, không thì báo "Cầu thủ này không có trận nào có rating gần đây". Trùng cầu thủ → "… đã có trong bộ".
- Ô "loại trò" của chương trình tự có "Đoán rating" khi trò được đăng ký vào `GAMES`.

### 4.6 Khuôn trò chơi và phòng chơi

Khuôn `GameDef` hiện tại xoay quanh 6 cột gợi ý lật dần và ô đoán tên. Trò rating cần thêm:

- **Kiểu trả lời mới** `input: "rating-slider"`.
- **Dữ liệu màn chơi riêng của trò**, an toàn để gửi cho mọi người khi đang chơi: cầu thủ (tên, đội, ảnh), trận (giải, hai đội, tỉ số, ngày), 6 ô thông số, bản đồ (nếu có). Thêm một hàm tuỳ chọn vào `GameDef` trả dữ liệu này, và một trường tương ứng trong `RoomView`. Tên do người làm đặt. **Không bao giờ chứa rating.**
- `clues`/`hints`/`hostCells`: trò rating trả mảng rỗng.
- `answer(s)`: thẻ đáp án (tên = rating, ví dụ "8.4"; phụ đề = cầu thủ · trận; ảnh = cầu thủ), chỉ gửi khi câu kết thúc (quy tắc hiện có).
- **Kết quả cuối câu** cần hiện **số mỗi người đã đoán** và độ lệch. Hiện `MemberView` chỉ có `marks`. Thêm thông tin lần đoán của từng người vào view, **chỉ khi câu đã kết thúc** (khi đang chơi, người khác chỉ biết "đã trả lời", như hiện nay).
- `GuessRec` cho trò rating: `id` = chuỗi số đã đoán (ví dụ "8.4"), `ok` theo §4.4.
- **Không để lộ rating qua đường vòng khi câu còn đang chạy** (hiện code đang làm lộ, phải sửa cho trò rating):
  - `roomView` hiện gửi đáp án cho người đã `done`. Với trò rating, trả lời xong là `done`, nên đáp án **chỉ** được gửi khi câu kết thúc (`phase = end`), không gửi theo `done` của từng người.
  - Điểm câu và dấu đúng (`ok`, `marks`, `score`) của người đã trả lời hiện được gửi cho cả phòng (và cho chính họ). Từ điểm của mình, người chơi suy ra được rating, chỉ còn 2 khả năng. Với trò rating, khi câu còn chạy mọi view chỉ được biết "đã trả lời", kể cả view của chính người đó (họ chỉ thấy số mình đã đoán). Điểm, dấu đúng và độ lệch chỉ hiện khi câu kết thúc.
  - Test phòng (§4.8) kiểm tra cả ba điều này trên toàn bộ JSON của view.
- **Giới hạn đọc bộ đề**: `listPack` hiện đọc tối đa 500 dòng của `room_pack` mới lọc; khi hai bộ dùng chung bảng, lọc theo loại phải nằm trong câu truy vấn (hoặc giới hạn tính riêng từng loại), để bộ này không chiếm chỗ của bộ kia.

### 4.7 Giao diện

**Người chơi, đang chơi** (component mới, không dùng `Board`):
```
 Vòng 2/3 · Câu 1/3 · Đoán rating            ⏱ 24s
 [ảnh] L. Messi · Argentina
 World Cup · 17/06/2026 · Argentina 3-0 Algeria
 ┌────────────────────────────────┐
 │  hình sân: heat map / shot map │   ← chỉ khi câu có bản đồ
 └────────────────────────────────┘
 │ 80 phút │ 4/6 sút trúng │ 30/37 chuyền │
 │ xG 0.57 │ mất bóng 15   │ 3/8 tranh chấp│
            Rating của Messi trận này?
                    [ 6.5 ]
   3.0 ━━━━━━━━━━━●━━━━━━━━━ 10.0
     [-0.1]    [Chốt đáp án]    [+0.1]
 (chip người chơi: đã trả lời / đang nghĩ…)
```
- Thanh trượt bắt đầu ở 6.5. Chốt xong thì thanh trượt khoá, hiện "Bạn đoán 8.4 · chờ N người".
- Đội cầu thủ đá cho được tô đậm trong dòng tỉ số.
- **Heat map**: hình sân nằm ngang, các điểm vẽ thành vùng mờ (SVG, không thêm thư viện). **Shot map**: chấm theo vị trí sút, màu theo kết quả (bàn / trúng đích / trượt / bị chặn), có chú thích. Trục toạ độ theo dữ liệu Uniscore; người làm kiểm tra hướng tấn công bằng vài trận thật (bàn thắng phải nằm gần khung thành đối phương).
- Phải vừa màn hình điện thoại cùng thanh trượt và nút chốt mà không cần cuộn quá nhiều.

**Hết câu**: hiện rating thật thật to, "Bạn đoán 8.4 · lệch 0.4 · +612 điểm", và **dòng công bố người đoán sát nhất**: "Sát nhất: An đoán 9.9 (lệch 0.1)". "Sát nhất" xét theo **độ lệch nhỏ nhất**, không theo điểm (điểm còn tính tốc độ). Nhiều người cùng độ lệch nhỏ nhất thì nêu tên tất cả. Không ai trả lời thì không có dòng này. Dòng công bố có ở cả sheet kết quả của người chơi lẫn màn chủ phòng. Danh sách xếp hạng bên dưới vẫn theo tổng điểm cả buổi như hiện tại, mỗi dòng thêm số người đó đoán và độ lệch; ai không trả lời ghi "Không trả lời".

**Chủ phòng**: thấy cùng màn câu hỏi như người chơi (không có thanh trượt), số người đã trả lời, đồng hồ, nút "Kết thúc câu". **Không thấy rating** khi đang chơi (giống luật đã áp dụng cho hai trò kia). Hết câu thấy rating và số mỗi người đoán.

### 4.8 Chế độ mock và kiểm tra

- `UNISCORE_MOCK=1` (dev offline, test) phải chạy được trò rating: thêm dữ liệu mock cố định (vài trận với thông số, heat map, shot map của vài cầu thủ trong `MOCK_PLAYERS`), lấy từ dữ liệu thật như `mockClubs.ts`.
- Test (`npm test`, `node:test` như hiện có), tối thiểu:
  - Chấm điểm: lệch 0 / 0.4 / ≥ 2.0; hệ số thời gian; đầu vào sai bị từ chối; làm tròn nửa lên.
  - Rút ô thông số: đúng 6 ô, ô ghép tính 1, ưu tiên khác 0, bù ô 0 khi thiếu, không bao giờ có rating.
  - Rút trận: bỏ trận dự bị, trận không rating, dưới 30 phút.
  - Phòng: một câu rating kết thúc khi mọi người trả lời; khi đang chơi, không view nào (người chơi đã trả lời, chưa trả lời, chủ phòng) chứa rating, điểm câu, dấu đúng hay độ lệch (kiểm tra toàn bộ JSON); hết câu thấy rating, số từng người đoán và người sát nhất (kể cả trường hợp hoà); tổng điểm cộng đúng.
  - Bộ đề: mục rating không lọt vào trò Đoán cầu thủ và danh sách bộ đề hiện có; mục cũ không có `kind` vẫn là của trò Đoán cầu thủ.
- `npm run typecheck` sạch.

## 5. Ràng buộc

- Next.js 15 App Router, React 19, Supabase; không thêm dependency, không thêm bảng hay cột.
- Rating thật chỉ ở server cho tới khi câu kết thúc.
- Giao diện và văn bản tiếng Việt, theo style hiện có (`globals.css`, các class `card`, `prow`, `btn`, `dock`…).
- Các thay đổi trước đó phải giữ: khoá nút "Câu tiếp theo" 4 giây sau khi câu kết thúc, câu trả lời trễ bị từ chối kèm thông báo, lỗi mạng của poll không hiện.

## 6. Để người làm tự quyết

- Tên file, tên hàm, tên trường mới trong `GameDef`/`RoomView`, cách chia component.
- Cách vẽ heat map (độ mờ, bán kính điểm) và màu shot map, miễn đọc được trên nền tối hiện có.
- Câu chữ Việt cho từng ô thông số (bảng §4.3 là mẫu).
- Có cache kết quả `events/last/0` hay không (dữ liệu đổi sau mỗi trận; nếu cache thì ngắn, ví dụ 1 giờ như các `revalidate` hiện có).
- Bố cục chính xác trên màn hình rộng.

## 7. Thứ tự gợi ý

1. Dữ liệu: hàm Uniscore mới + mock + rút trận/ô thông số + chấm điểm (kèm test).
2. Bộ cầu thủ rating: store (lọc theo `kind`), API admin, khung trong trang Quản lý; ghi cầu thủ đã xuất hiện trong buổi và luật rút chéo cho cả hai trò.
3. Khuôn trò + phòng: trường dữ liệu màn chơi, kiểu trả lời mới, số đoán của từng người khi hết câu; đăng ký trò (kèm test phòng).
4. Giao diện người chơi, chủ phòng, kết quả; heat map và shot map.
