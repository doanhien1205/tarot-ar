# Huyền Ảnh · Tarot AR

Trải bài Tarot lơ lửng ngay trong căn phòng của bạn. Camera làm nền, 78 lá Rider–Waite–Smith nổi phía trên, và **bàn tay bạn là con trỏ**:

| Cử chỉ | Tác dụng |
| --- | --- |
| Khua tay trước ống kính | Xào bài (chuyển động của tay và nhiễu ảnh camera được trộn vào hạt giống xào bài) |
| Chỉ vào một lá, chụm ngón cái + ngón trỏ | Rút lá đó |
| Xoè bàn tay | Lật lá kế tiếp |

Sau khi lật hết, **Claude** luận giải theo đúng câu hỏi của bạn (streaming), và bạn có thể hỏi tiếp về trải bài. Bàn tay được vẽ thành một chòm sao vàng; nghiêng điện thoại thì các lá bài trôi nhẹ theo.

Không có camera, không cấp quyền, hay không muốn giơ tay? Mọi thứ đều làm được bằng chạm, chuột, hoặc bàn phím (←/→ chọn lá, Enter rút/lật). Không có API key thì ứng dụng tự viết một bản luận giải ngoại tuyến từ ý nghĩa gốc của các lá.

## Chạy thử

```bash
npm install
npm run dev        # http://localhost:5173
```

Camera chỉ hoạt động trên `localhost` hoặc HTTPS. Để thử trên điện thoại, hãy deploy (bên dưới) hoặc dùng một tunnel HTTPS.

```bash
npm run build      # kiểm tra kiểu + build ra dist/
```

## Luận giải bằng Claude

Hai cách, chọn một:

1. **Key của người dùng** — mở ⚙︎ Cài đặt, dán Anthropic API key. Key chỉ nằm trong `localStorage` của trình duyệt đó và được gửi thẳng tới API của Anthropic.
2. **Proxy giữ key** — deploy `worker/` (Cloudflare Worker) rồi build với `VITE_AI_PROXY_URL=https://<worker>.workers.dev`. Khách vào trang không cần key. Xem ghi chú đầu file `worker/index.js`; nhớ sửa `ALLOWED_ORIGINS` trong `worker/wrangler.toml` và đặt giới hạn tần suất, vì ai gọi được proxy là tiêu tiền của bạn.

Model: `claude-opus-5-5`, có bật fallback phía server khi model từ chối. Prompt nằm ở `src/reading.ts`.

## Deploy

`.github/workflows/deploy.yml` build và đẩy lên GitHub Pages mỗi lần push vào `main`. Cần bật một lần: **Settings → Pages → Source: GitHub Actions**. Nếu dùng proxy, thêm repository variable `VITE_AI_PROXY_URL`.

## Cấu trúc

```
src/main.ts      điều phối các pha: intro → xào → rút → lật → luận giải
src/table.ts     78 lá bài (DOM + CSS transform) và mọi bố cục: chồng, xoáy, quạt, trải
src/hands.ts     MediaPipe Hand Landmarker → con trỏ, chụm, xoè, tốc độ tay
src/camera.ts    luồng camera và phép đổi toạ độ video → màn hình
src/fx.ts        canvas phủ: chòm sao bàn tay, con trỏ, bụi vàng
src/reading.ts   gọi Claude (Anthropic SDK, streaming) + bản luận giải ngoại tuyến
src/cards.ts     78 lá: tên Việt, từ khoá xuôi/ngược, các kiểu trải bài
worker/          proxy tuỳ chọn cho API key
```

Nhận diện tay chạy hoàn toàn trên máy (WASM + model tự host, không CDN); hình ảnh camera không rời khỏi thiết bị. Trên máy có GPU chậm, ứng dụng tự đo và chuyển sang chạy bằng CPU nếu nhanh hơn.

Tham số URL tiện cho việc thử: `?seed=123` (xào bài cố định), `?debug` (lộ `window.__dbg`).

## Nguồn & giấy phép

- Ảnh bài: [metabismuth/tarot-json](https://github.com/metabismuth/tarot-json) (MIT) — bản scan bộ Rider–Waite–Smith, thuộc phạm vi công cộng tại Mỹ (chưa hẳn ở EU), đã chuyển sang WebP.
- `public/models/hand_landmarker.task`: MediaPipe, Apache-2.0.
- Phông chữ: Cormorant Garamond, Be Vietnam Pro (OFL).
