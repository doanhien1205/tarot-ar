# Huyền Ảnh · Tarot AR

[English](README.md) · **Tiếng Việt** · [Chạy thử ngay](https://doanhien1205.github.io/tarot-ar/)

![Một lần trải bài ba lá](docs/media/demo.gif)

Trải bài Tarot lơ lửng ngay trong căn phòng của bạn. Camera làm nền, 78 lá Rider–Waite–Smith nổi phía trên, và **bàn tay bạn là con trỏ**:

| Cử chỉ | Tác dụng |
| --- | --- |
| Khua tay trước ống kính | Xào bài (chuyển động của tay và nhiễu ảnh camera được trộn vào hạt giống xào bài) |
| Chỉ vào một lá, chụm ngón cái + ngón trỏ | Rút lá đó |
| Xoè bàn tay | Lật lá kế tiếp |

Mọi thứ là 3D thật (Three.js): bộ bài bay thành một vành đai quanh **hỗn thiên nghi** bằng vàng khi bạn xào, xếp thành chồng có độ dày, xoè quạt, bay vòng cung vào vị trí và lật giữa không trung. Nét vàng trên lưng bài bắt sáng theo góc nhìn, và **bàn tay bạn (hoặc con chuột) là một ngọn đèn** rọi lên các lá. Model và ánh sáng môi trường được dựng bằng Blender.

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

## Luận giải bằng AI

Mở ⚙︎ Cài đặt, chọn "Ai luận giải" rồi dán key của bạn. Key chỉ nằm trong `localStorage` của trình duyệt đó và chỉ gửi thẳng tới nhà cung cấp bạn chọn.

- **Claude · Anthropic API:** Anthropic API key, model `claude-opus-5-5`.
- **AWS Bedrock:** Bedrock API key. Dùng được mọi model chat mà tài khoản có: Claude (cần bật riêng trong AWS), GLM (`zai.glm-5`), Mistral… Dán key vào là app tự dò những model key đó chạy được, rồi bạn chọn trong danh sách.
- **Google Gemini:** Gemini API key; app tự chọn bản Flash mới nhất, hoặc bạn tự điền tên model.

Không có key thì app viết bản luận giải ngoại tuyến. Muốn khách vào trang không cần key thì deploy proxy trong `worker/` (xem ghi chú đầu file `worker/index.js`). Đừng bao giờ đưa key vào repo hay vào bản build công khai.

## Thư viện 78 lá bài

Bấm "Học ý nghĩa 78 lá bài" ở màn hình đầu, hoặc mở sổ bài → tab "78 lá bài". Mỗi lá có 4 từ khoá cốt lõi, mục "Trong hành động", mô tả hình ảnh trên lá, các lá liên quan, và diễn giải xuôi/ngược theo 7 mục: Dẫn nhập, Tổng quan, Công việc, Tình yêu, Tài chính, Sức khỏe, Tinh thần. Khi phóng to một lá vừa rút, bấm "Đọc ý nghĩa đầy đủ" để mở đúng lá đó.

Nội dung nằm trong `src/content/*.json`, được viết riêng cho dự án này và đi kèm app nên đọc được cả khi không có mạng. Sửa nội dung xong chạy `node scripts/validate-content.mjs` để kiểm tra cấu trúc và độ dài.

## Quay video, nhật ký và cộng đồng

- **Quay video:** tick "Quay video lần trải bài này" ở màn hình đầu. Video được dựng ngay trên máy (camera, lá bài, nhãn, câu hỏi) và chỉ nằm trên máy bạn; bấm "Lưu video" để lưu hoặc chia sẻ qua bảng chia sẻ của hệ thống.
- **Nhật ký:** mọi lần trải bài tự lưu trong trình duyệt, không cần tài khoản, không cần mạng. Mở bằng nút sổ ở góc trên.
- **Cộng đồng:** đăng nhập bằng Google để giữ nhật ký theo tài khoản và đăng một lần trải bài lên bảng tin công khai (có thể kèm câu hỏi hoặc không, gỡ được bất cứ lúc nào).

Phần tài khoản chạy trên Firebase, cấu hình ở `src/firebase.config.ts` (đặt `null` để tắt). Dự án Firebase cần: bật đăng nhập Google, thêm tên miền chạy app vào Authorized domains, tạo Firestore và xuất bản luật trong `firestore.rules`.

## Deploy

`.github/workflows/deploy.yml` build và đẩy lên GitHub Pages mỗi lần push vào `main`. Cần bật một lần: **Settings → Pages → Source: GitHub Actions**. Nếu dùng proxy, thêm repository variable `VITE_AI_PROXY_URL`.

## Bản native cho iPhone (Capacitor)

Thư mục `ios/` là một project Xcode bọc bản web trong WKWebView, đã khai báo quyền camera và cảm biến chuyển động. Cần máy Mac có Xcode.

```bash
npm install
npm run ios        # build web, đồng bộ vào ios/, mở Xcode
```

Trong Xcode: chọn target **App → Signing & Capabilities**, chọn Team (Apple ID cá nhân miễn phí cũng được; nếu Xcode báo trùng thì đổi Bundle Identifier), cắm iPhone, chọn máy ở thanh trên cùng rồi bấm ▶. Lần đầu cần bật Developer Mode trên iPhone (Cài đặt → Quyền riêng tư & Bảo mật) và tin cậy chứng chỉ (Cài đặt → Cài đặt chung → Quản lý VPN & Thiết bị). Sau khi đã ký một lần, `npm run ios:run` build và cài thẳng từ dòng lệnh.

## Cấu trúc

```
src/main.ts      điều phối các pha: intro → xào → rút → lật → luận giải
src/stage3d.ts   sân khấu Three.js: ánh sáng, model Blender, hỗn thiên nghi, bụi sao, đèn theo tay
src/table.ts     78 lá bài 3D và mọi đội hình: quỹ đạo, chồng, quạt, trải (tính theo pixel màn hình)
src/hands.ts     MediaPipe Hand Landmarker → con trỏ, chụm, xoè, tốc độ tay
src/camera.ts    luồng camera và phép đổi toạ độ video → màn hình
src/fx.ts        canvas phủ: chòm sao bàn tay, con trỏ, bụi vàng
src/reading.ts   gọi Claude (Anthropic SDK, streaming) + bản luận giải ngoại tuyến
src/cards.ts     78 lá: tên Việt, từ khoá xuôi/ngược, các kiểu trải bài
worker/          proxy tuỳ chọn cho API key
blender/         script dựng model + bản đồ ánh sáng
```

## Tài sản 3D (Blender)

`blender/build_assets.py` dựng mọi thứ bằng code, không có file `.blend` vẽ tay:

- `public/models/card.glb` — lá bài bo góc, vát cạnh, ba vật liệu (mặt, lưng, viền vàng).
- `public/models/armillary.glb` — hỗn thiên nghi: ba vòng lồng nhau có khắc vạch, vành chân trời 12 cung, trục, pha lê, mặt trời, mặt trăng, vỏ sao.
- `public/env/altar.hdr` — bản đồ môi trường render bằng Cycles (softbox ấm, ánh tím, các đốm nến) để vàng có thứ mà phản chiếu.

Các file kết quả đã được commit nên build web không cần Blender. Muốn sửa rồi dựng lại:

```bash
pip install bpy                      # hoặc: blender -b -P blender/build_assets.py
python blender/build_assets.py
```

Nhận diện tay chạy hoàn toàn trên máy (WASM + model tự host, không CDN); hình ảnh camera không rời khỏi thiết bị. Trên máy có GPU chậm, ứng dụng tự đo và chuyển nhận diện tay sang CPU nếu nhanh hơn; nếu khung hình vẫn chậm, cảnh 3D tự giảm độ phân giải rồi tắt đổ bóng. Cần WebGL.

Tham số URL tiện cho việc thử: `?seed=123` (xào bài cố định), `?debug` (lộ `window.__dbg`).

## Nguồn & giấy phép

- Ảnh bài: [metabismuth/tarot-json](https://github.com/metabismuth/tarot-json) (MIT) — bản scan bộ Rider–Waite–Smith, thuộc phạm vi công cộng tại Mỹ (chưa hẳn ở EU), đã chuyển sang WebP.
- `public/models/hand_landmarker.task`: MediaPipe, Apache-2.0.
- Model 3D và HDR: sinh từ `blender/build_assets.py` trong repo này.
- Phông chữ: Cormorant Garamond, Be Vietnam Pro (OFL).
