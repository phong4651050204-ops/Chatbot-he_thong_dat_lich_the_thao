# SportBook Chatbot — trợ lý AI tư vấn & đặt sân thể thao

Chatbot dạng cửa sổ chat nhỏ, nói chuyện tự nhiên để tìm sân, gợi ý phương án thay thế khi sân kín và đặt lịch hoàn chỉnh.
Không cần cài thư viện ngoài (chỉ cần Node.js ≥ 18).

## Chạy thử (không cần API key)

```bash
npm start            # mở http://localhost:3000, bấm bong bóng chat góc phải
npm test             # 11 bài test backend + hội thoại
node test/fake-llm.js  # kiểm tra vòng lặp Function Calling bằng LLM giả
```

Khi chưa có API key, server chạy **chế độ mock**: một bộ hiểu tiếng Việt bằng luật, vẫn gọi đúng các tool của backend. Dùng để xem giao diện và luồng đặt sân. Muốn hiểu ngôn ngữ tự nhiên thật sự thì bật LLM (bên dưới).

## Bật LLM thật

```bash
cp .env.example .env     # rồi điền key
```

| Nhà cung cấp | Biến cần điền |
|---|---|
| Claude (Anthropic) | `ANTHROPIC_API_KEY`, tùy chọn `ANTHROPIC_MODEL` |
| OpenAI hoặc API tương thích OpenAI (Gemini, Groq, OpenRouter, Ollama…) | `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` |

Có key nào thì tự dùng key đó, hoặc ép bằng `LLM_PROVIDER=anthropic|openai|mock`. Nếu LLM lỗi mạng hoặc hết hạn mức, bot tự chuyển sang chế độ dự phòng để cuộc chat không bị đứt.

## Kiến trúc (đúng theo 5 bước bạn đề xuất)

| Bước | Làm gì | File |
|---|---|---|
| 1. Khách nhắn tin | Widget chat, thẻ gợi ý bấm được, nút chọn nhanh | `public/chat-widget.js` |
| 2. LLM + Function Calling | Bóc tách môn/giờ/ngày/khu vực/ngân sách và gọi tool | `src/llm.js`, `src/tools.js` |
| 3. Backend kiểm tra dữ liệu thật | Sân trống, giá, validate, chống đặt trùng | `src/booking.js` |
| 4. Thuật toán sân thay thế | Khi sân kín: chấm điểm theo lệch giờ, lệch ngày, khoảng cách, ngân sách, đánh giá | `findAlternatives()` trong `src/booking.js` |
| 5. LLM đóng vai tư vấn viên | Nhận dữ liệu thật rồi tư vấn, khuyên 1 phương án kèm lý do | system prompt trong `src/llm.js` |

Bốn tool LLM được gọi: `search_courts`, `create_booking`, `lookup_booking`, `cancel_booking`.

Các nguyên tắc đã cài sẵn:
- **LLM không được bịa**: sân, giờ trống và giá đều lấy từ tool. Prompt cấm bịa khuyến mãi hoặc tạo áp lực giả (kiểu "sắp hết sân" khi dữ liệu không nói vậy). Thuyết phục bằng dữ kiện thật: đánh giá, giá, khoảng cách, sân trong nhà.
- **Chỉ đặt sau khi khách xác nhận**: bot tóm tắt rồi hỏi lại, mới gọi `create_booking`.
- **Backend kiểm tra lại lần cuối** ngay trước khi ghi. Nếu sân vừa bị người khác đặt, trả `SLOT_TAKEN` kèm phương án thay thế.

### Thuật toán sân thay thế

Với mỗi sân cùng môn, thử dịch giờ ±3 tiếng (bước 30 phút) và sang +1/+2 ngày, giữ phương án tốt nhất của từng sân. Điểm càng thấp càng tốt:

```
điểm = lệch giờ (1đ / 30 phút) + lệch ngày (8đ / ngày) + khoảng cách (0,7đ / km)
     + vượt ngân sách (6đ) − thưởng đánh giá ((rating − 4) × 2)
```

Mỗi cơ sở tối đa 2 gợi ý để danh sách đa dạng. Mỗi phương án có `reasons` (VD: "Lệch giờ: chơi sớm hơn 1 giờ", "Cách Bình Thạnh khoảng 6.5 km") để LLM giải thích đánh đổi cho khách. Trọng số nằm ở một dòng trong `findAlternatives()`, chỉnh theo thực tế kinh doanh của bạn.

## Nhúng vào giao diện của bạn

```html
<script src="https://YOUR-SERVER/chat-widget.js"
        data-title="Mia · Trợ lý đặt sân"
        data-accent="#16a34a"></script>
```

`data-api-base` (mặc định là origin của file script), `data-open="true"` để mở sẵn. Widget dùng Shadow DOM nên không đụng CSS trang của bạn. Điều khiển bằng JS: `SportBookChat.open()`, `.close()`, `.send("text")`, `.reset()`.

## Nối vào database thật

Hiện dữ liệu sân là dữ liệu mẫu (`src/data.js`), lịch đặt nằm trong RAM (`src/booking.js`). Để dùng hệ thống thật, giữ nguyên chữ ký và định dạng trả về của các hàm này, chỉ thay thân hàm bằng truy vấn DB hoặc gọi API đặt lịch hiện có của bạn:

- `searchCourts(args)`: lấy danh sách sân + kiểm tra trống (thay `COURTS`, `isFree`, `priceFor`).
- `findAlternatives(req, excludeIds, limit)`: giữ thuật toán, chỉ đổi nguồn dữ liệu sân.
- `createBooking`, `lookupBookings`, `cancelBooking`: ghi/đọc đơn thật. **Phần ghi phải atomic** (transaction hoặc unique constraint trên sân + khung giờ) để không bị đặt trùng khi nhiều người cùng đặt.

Cũng nên sửa trong system prompt (`src/llm.js`) các thông tin cụ thể của bạn: danh sách môn, khu vực, giờ mở cửa, giờ cao điểm, chính sách hủy.

## REST API (cho giao diện đặt sân gọi thẳng, không qua LLM)

| Endpoint | Mô tả |
|---|---|
| `POST /api/chat` `{sessionId, message}` | Trả `{reply, cards, booking, chips, mode}` |
| `POST /api/reset` `{sessionId}` | Xóa hội thoại |
| `POST /api/courts/search` | Cùng tham số với tool `search_courts` |
| `POST /api/bookings` / `GET /api/bookings?phone=` / `POST /api/bookings/cancel` | Đặt / tra cứu / hủy |
| `GET /api/health` | Kiểm tra trạng thái và chế độ LLM |

## Trước khi đưa lên production

- **API key chỉ nằm ở server**, không bao giờ đưa vào code phía trình duyệt (widget đã gọi qua `/api/chat`).
- Giới hạn CORS: hiện đang để `*` cho tiện demo, hãy đổi thành domain của bạn trong `server.js`.
- Session đang lưu RAM và rate limit theo IP trong tiến trình. Khi chạy nhiều instance, chuyển sang Redis.
- Các endpoint đặt/hủy/tra cứu đang xác thực bằng mã đặt + số điện thoại. Nếu hệ thống của bạn có đăng nhập, dùng danh tính người dùng thay cho số điện thoại.
- Thêm log hội thoại và theo dõi chi phí token. Số điện thoại là dữ liệu cá nhân, cần có chính sách lưu trữ.

## Cấu trúc

```
server.js            HTTP server, session, rate limit, REST
src/llm.js           LLM + Function Calling (Anthropic / OpenAI-compatible), system prompt
src/tools.js         Định nghĩa 4 tool + executor
src/booking.js       Kiểm tra sân thật, đặt/hủy, thuật toán sân thay thế
src/data.js          Dữ liệu mẫu (thay bằng DB)
src/mock.js          Chế độ demo không cần LLM
src/ui.js            Biến kết quả tool thành thẻ gợi ý cho widget
src/time.js          Ngày giờ + định dạng tiếng Việt
public/chat-widget.js  Widget chat nhúng được
public/index.html    Trang demo
test/                run.js (11 test), fake-llm.js
```
