# Cầu thủ bí ẩn · Uniscore mini game

Mini game đoán cầu thủ theo kiểu Wordle, dùng dữ liệu thật từ API uniscore.

- **Đề đang mở**: admin bật đề lúc nào thì mọi người chơi lúc đó. 5 lượt, mỗi lượt 30 giây, mỗi lượt sai lật thêm 1 gợi ý.
- **Chơi cùng nhau**: người tạo phòng làm chủ phòng (không đoán): chọn đề từ bộ đề admin soạn, xem đáp án và tiến độ từng người, chuyển lượt hoặc mở ván mới. Người chơi vào bằng mã QR hoặc link; lượt chuyển khi mọi người đã trả lời hoặc hết giờ.
- **Xếp hạng**: bảng điểm của đề hiện tại.
- **Quản lý**: nhập passcode, tìm cầu thủ bất kỳ trên uniscore (hoặc Ngẫu nhiên), sắp thứ tự gợi ý, Bật đề ngay / Chơi thử / Kết thúc đề; soạn bộ đề cho phòng chơi (thêm từng người hoặc lấy ngẫu nhiên từ đội hình 26 CLB lớn).

Đáp án và đồng hồ nằm ở server: trình duyệt chỉ nhận gợi ý đã lật và kết quả so sánh của từng lần đoán.

## Kiến trúc

| Phần | Công nghệ |
|---|---|
| Web + API | Next.js 15 (App Router) trên Vercel |
| Dữ liệu cầu thủ | `api.uni-score.com` qua API route `/api/search` (cache 10 phút) và chi tiết cầu thủ (cache 1 giờ) |
| Lưu trữ | Supabase Postgres, chỉ server đọc/ghi (RLS bật, không có policy) |
| Realtime | Supabase Realtime broadcast để báo "có thay đổi"; trình duyệt tự tải lại trạng thái, kèm polling dự phòng |
| Người chơi | Không cần đăng nhập: mỗi trình duyệt có một mã ngẫu nhiên và một tên hiển thị |
| Admin | Passcode trong biến môi trường, cookie ký HMAC |

Ảnh cầu thủ, logo CLB, giải và cờ lấy thẳng từ `img.uniscore.com` (ID ảnh được mã hoá giống web uniscore, xem `encodeId` trong `lib/uniscore.ts`).

## Triển khai

### 1. Supabase
1. Tạo project tại https://supabase.com (gói Free là đủ).
2. Vào **SQL Editor**, chạy toàn bộ file `supabase/schema.sql`.
3. Vào **Project Settings → API**, lấy `Project URL`, `anon public key` và `service_role key`.

### 2. Vercel
1. Đẩy thư mục này lên một repo GitHub (hoặc GitLab), rồi **Add New → Project** trên Vercel và chọn repo đó.
   Không dùng Git: chạy `npx vercel` trong thư mục này.
2. Thêm biến môi trường (Settings → Environment Variables):

| Biến | Giá trị |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (chỉ dùng ở server) |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key (cho realtime) |
| `ADMIN_PASSCODE` | passcode vào tab Quản lý |
| `ADMIN_SECRET` | chuỗi ngẫu nhiên dài, dùng ký cookie admin |

3. Deploy. Mở trang, vào tab **Quản lý**, nhập passcode, chọn cầu thủ và bấm **Bật đề ngay**.

> Bắt buộc có Supabase khi chạy trên Vercel. Không có Supabase, app dùng bộ nhớ tạm của từng server, dữ liệu sẽ mất và mỗi người có thể thấy một trạng thái khác nhau.

## Chạy ở máy

```bash
npm install
cp .env.example .env.local      # để trống phần Supabase là chạy bằng bộ nhớ tạm
npm run dev                     # http://localhost:3000
```

Không vào được API uniscore (ví dụ mạng công ty chặn): đặt `UNISCORE_MOCK=1` để dùng 40 cầu thủ mẫu có sẵn trong `lib/mockPlayers.ts`.

## Cấu trúc

```
app/api/round        đề đang mở: xem, bắt đầu, đoán
app/api/rooms        phòng chơi: tạo, vào, bắt đầu, đoán, rời
app/api/leaderboard  bảng xếp hạng
app/api/admin        đăng nhập, bật/kết thúc đề, chơi thử, chọn ngẫu nhiên
app/api/search       tìm cầu thủ qua uniscore
lib/game.ts          luật: gợi ý, so sánh xanh/vàng/xám, tính điểm
lib/daily.ts         logic đề đang mở (đồng hồ chạy ở server)
lib/rooms.ts         logic phòng chơi (khoá lạc quan theo version)
lib/uniscore.ts      client API uniscore + URL ảnh
lib/store.ts         Supabase hoặc bộ nhớ tạm
components/          giao diện (React)
```

## Luật tính điểm

Điểm = điểm của lượt (1000, 800, 600, 400, 200) − 100 × (1 − số giây còn lại / 30). Mỗi lượt nằm gọn trong dải 100 điểm của nó, nên đúng ở lượt trước luôn cao hơn đúng ở lượt sau.
Gợi ý gần đúng (vàng): cùng châu lục (quốc tịch), giải cùng quốc gia, tuổi hoặc số áo lệch không quá 2.
