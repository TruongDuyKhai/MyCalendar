# Changelog

Mỗi lần chỉnh sửa/nâng cấp thành công thì thêm một mục **ở đầu** file theo mẫu:

```
## [phiên bản] - YYYY-MM-DD: Tiêu đề ngắn
### Thêm / Sửa / Xoá
- … (file liên quan)
### Quyết định kỹ thuật
- … (vì sao chọn cách này)
### Đã kiểm chứng
- typecheck, test (số lượng), chạy thử gì
### Chưa làm / Lưu ý
- …
```

---

## [0.8.2] - 2026-12-21: Sắp lại bố cục trang Tổng quan

Chủ dự án báo (kèm ảnh màn hình rộng): thẻ "Sắp tới" bị kéo cao bằng thẻ Thời tiết nên trống một khoảng lớn.

### Nguyên nhân

- Các thẻ nằm chung một lưới 3 cột: thẻ cùng hàng luôn cao bằng nhau, nên thẻ Thời tiết (cao) kéo giãn "Sắp tới" (span 2 cột, thường ngắn).

### Sửa (`apps/web/src/pages/DashboardPage.tsx`)

- Bố cục theo **bề rộng vùng nội dung** (container query của Tailwind 4: `@container`, `@2xl` = 42rem, `@4xl` = 56rem) thay vì bề rộng màn hình, vì thanh bên đã chiếm 240px.
  - Rộng (≥ 56rem): **cột chính 2/3** xếp chồng Sắp tới → Việc cần làm | Thói quen → Đếm ngược | Ghi chú; **cột phụ 1/3** là Thời tiết. Hai cột độc lập nên không thẻ nào bị kéo giãn. Tắt thẻ thời tiết thì cột chính chiếm cả bề ngang.
  - Hẹp hơn: một cột, Thời tiết đứng ngay sau Sắp tới (cột chính dùng `display: contents` + `order`); các cặp thẻ thành 2 cột từ 42rem.
  - Cặp thẻ mà một thẻ ẩn (chưa có thói quen / đếm ngược) thì thẻ còn lại chiếm cả hàng, không để trống nửa hàng.
- Phần **Hệ thống** (Discord bot, Máy chủ (trước là "Hệ thống"), Lộ trình, Tác vụ định kỳ) gom xuống cuối trang dưới một tiêu đề nhỏ, tách bằng đường kẻ.
- Lời chào theo giờ (`greetingFor` trong `lib/format.ts`): Chào buổi sáng / trưa / chiều / tối, khuya thì "Khuya rồi, nghỉ sớm nhé 🌙".
- Thẻ Thời tiết (`components/WeatherCard.tsx`): khi thẻ rộng từ 36rem (màn vừa, thẻ nằm dưới "Sắp tới") thì chia hai cột: hiện tại + 24 giờ bên trái, 7 ngày bên phải; thêm tiêu đề nhỏ "24 giờ tới", "7 ngày tới".

### Đã kiểm chứng

- `npm run typecheck` sạch; `npm test`: 189 + 312 + 56 = 557 test pass (thêm 1 test lời chào).
- Chạy thật (bản build, cổng 3999, DB tạm có 4 việc, 2 thói quen, 3 ghi chú, thời tiết Đà Nẵng) ở 1886px, 1024px, 375px: không còn thẻ bị kéo giãn; ở 375px trang không tràn ngang, thứ tự Sắp tới → Thời tiết → Việc → Thói quen → Ghi chú → Hệ thống; tắt thời tiết thì "Sắp tới" rộng hết 1152px.

### Chưa làm / Lưu ý

- Ở màn rộng, cột chính và cột thời tiết có thể kết thúc ở độ cao khác nhau (cột nào ngắn hơn thì để trống bên dưới); không kéo giãn thẻ nào để lấp.

---

## [0.8.2] - 2026-12-21: Thời tiết trực tuyến trên Tổng quan

Theo yêu cầu chủ dự án: thêm cập nhật thời tiết trực tuyến trên website.

### Thêm

- Thẻ **Thời tiết** trên Tổng quan (`apps/web/src/components/WeatherCard.tsx`), đặt ngay dưới "Sắp tới":
  - Hiện tại: biểu tượng (ban đêm hiện trăng), nhiệt độ, mô tả, cao / thấp hôm nay, cảm giác như, độ ẩm, gió, khả năng mưa, UV cao nhất (kèm mức WHO), giờ mặt trời mọc / lặn.
  - 24 giờ tới (dải cuộn ngang, khả năng mưa từ 10% mới hiện) và 7 ngày tới (thanh nhiệt độ cùng thang cho cả tuần).
  - Tự làm mới mỗi 10 phút và khi quay lại tab; ghi giờ cập nhật, nguồn "Open-Meteo.com" (giấy phép CC BY 4.0 yêu cầu ghi nguồn); cảnh báo khi đang hiện dữ liệu cũ.
  - Ghim 📍 tên địa điểm, bấm vào là tới Cài đặt.
- API `GET /api/weather` → `WeatherResponse { enabled, report }` (kiểu trong `packages/shared/src/schemas/weather.ts`). Giờ là giờ wall theo `APP_TIMEZONE`, giống API sự kiện.
- `apps/server/src/modules/weather/`: `weather-client.ts` thêm `report()` (current + 24 giờ + 7 ngày) và hàm thuần `toWeatherReport`; `weather.service.ts` (cache 10 phút, lỗi thì dùng dữ liệu cũ tới 6 giờ, chờ 1 phút trước khi thử lại, gộp request trùng); `weather.routes.ts`.
- Cài đặt `weather.dashboard` (mặc định bật): trang Cài đặt đổi thẻ "Thời tiết trong bản tin" thành **Thời tiết** với hai ô: hiện trên Tổng quan / thêm vào bản tin. Cùng một địa điểm cho cả hai. Lưu cài đặt thì thẻ lấy lại ngay.
- `packages/shared/src/weather.ts`: `describeWeather(code, isDay)` (chuyển từ server sang, thêm biểu tượng ban đêm), `uvLevel`.
- Mã lỗi `SERVICE_UNAVAILABLE` (503, helper `unavailable()`): Open-Meteo lỗi mà chưa có dữ liệu cũ.

### Sửa

- `modules/digest/weather.ts` chuyển thành `modules/weather/weather-client.ts` (bản tin dùng `forecast` như cũ, chỉ đổi đường dẫn import trong `context.ts`, `digest.service.ts`, `test/helpers.ts`).
- Phiên bản 0.8.1 → 0.8.2 (4 file `package.json`).

### Quyết định kỹ thuật

- Giữ Open-Meteo (đã dùng cho bản tin): miễn phí cho dùng cá nhân, không cần key, có sẵn dữ liệu theo giờ và theo ngày. Đã kiểm tra tài liệu và gọi thử API thật: `forecast_hours=24` bắt đầu từ giờ hiện tại, giờ trả về dạng `YYYY-MM-DDTHH:mm` theo `timezone` gửi lên.
- Web không gọi thẳng Open-Meteo mà qua server: dùng chung cache cho mọi tab / thiết bị, toạ độ chỉ nằm trên server, giờ tính theo `APP_TIMEZONE` như phần còn lại của app.
- Cache nằm trong service (không trong client) để test được bằng client giả + đồng hồ giả; client vẫn giữ nguyên kiểu "lỗi thì trả null + ghi log".
- Thẻ thời tiết dùng `min-w-0`: ô lưới mặc định rộng theo nội dung, không có thì dải 24 giờ kéo cả trang rộng ra trên điện thoại (phát hiện khi chạy thử ở khung 375px).

### Đã kiểm chứng

- `npm run typecheck` sạch; `npm test`: 189 + 312 + 55 = 556 test pass (thêm 18: `weather.test.ts` ở shared, `weather-client.test.ts` (3 test mới cho `report`), `weather.service.test.ts` (4), `weather.routes.test.ts` (3), `weatherView.test.ts` (5), 1 test cài đặt nhóm cũ thiếu `dashboard`).
- Chạy thật (production build, cổng 3999, DB tạm, tắt bot / sao lưu / AI): `/api/weather` gọi Open-Meteo thật mất ~0,8 giây, lần sau trong 10 phút ~2 ms; chưa đăng nhập → 401; đổi địa điểm (Đà Lạt) lấy dữ liệu mới; tắt thẻ → `{ enabled: false, report: null }`. Mở web: thẻ hiện đúng ở màn 1024px và 375px, trang Cài đặt có hai ô mới.

### Chưa làm / Lưu ý

- Cài đặt cũ trong DB chưa có `dashboard` nên thẻ **tự hiện** sau khi cập nhật (mặc định bật), dùng địa điểm đã lưu (mặc định Hà Nội). Tắt ở Cài đặt nếu không cần.
- Chưa có chất lượng không khí (AQI, PM2.5) và cảnh báo mưa / nắng nóng qua Discord. Open-Meteo có API chất lượng không khí riêng nếu muốn thêm.
- Chưa chạy trên VPS: sau khi deploy cần `npm run build` rồi khởi động lại (server đọc `index.html` lúc khởi động). VPS cần gọi ra được `api.open-meteo.com` (bản tin vốn đã cần).

---

## [0.8.1] - 2026-12-20: Hiểu "30p sau", bỏ chữ "nhắc" đứng sau cụm thời gian

Chủ dự án báo: nhắn `30p sau nhắc đi tắm` thì bot lưu vào Hộp thư thay vì tạo việc cần làm.

### Nguyên nhân

- Bộ đọc câu chỉ hiểu `sau 30p` và `30p nữa`, chưa hiểu `30p sau`. Cụm `30p` bị hiểu thành "kéo dài 30 phút", câu không có ngày nên chế độ tự hiểu không tạo gì.
- Chữ "nhắc" chỉ được bỏ khi đứng đầu câu, nên `30p nữa nhắc đi tắm` ra tiêu đề "Nhắc đi tắm".

### Sửa (`packages/shared/src/nl/quick-parse.ts`)

- `RE_RELATIVE` nhận thêm "N đơn vị sau": `30p sau`, `2 tiếng sau`, `nửa tiếng sau`, `3 ngày sau`.
  - Không tính khi theo sau là "đó / khi / này / giờ / buổi / bữa…" (`2 tiếng sau giờ làm` vẫn là thời lượng).
  - Không tính khi ngay trước là chữ chỉ ngày giờ (`RE_RELATIVE_SAU_BLOCK`: thứ, ngày, mùng, tuần, tháng, năm, lúc, vào, `25/`…), để `thứ 6 tuần sau`, `ngày 3 tháng sau`, `tháng 3 năm sau` không thành "6 tuần / 3 tháng / 3 năm nữa".
- Luật mới `ruleNhacAfterTime`: "nhắc" ngay sau cụm thời gian đã hiểu cũng được bỏ và tính là việc cần làm (`30p nữa nhắc đi tắm`, `mai 9h nhắc gọi mẹ` → "Gọi mẹ", việc 09:00).

### Đã kiểm chứng

- `npm run typecheck` sạch; `npm test`: 187 + 301 + 50 = 538 test pass (thêm 11 test bộ đọc câu, 1 test tin DM).
- So với bản trước trên các câu dễ nhầm (`thứ 6 tuần sau`, `ngày 3 tháng sau`, `tháng 3 năm sau`, `25/12 năm sau`, `2 tiếng sau giờ làm`): kết quả không đổi.

### Chưa làm / Lưu ý

- Giới hạn có từ trước, chưa sửa: `tháng 3 năm sau` và `25/12 năm sau` chưa được hiểu thành ngày (câu lưu thành ghi chú).

---

## [0.8.1] - 2026-12-20: Nhắn DM là bot tự tạo lịch / việc, lệnh /dontin dọn tin của bot

Theo yêu cầu chủ dự án: nhắn tin cho bot là tự hiểu, không cần gõ lệnh; thêm lệnh dọn tin nhắn của bot trong DM.

### Thêm: tin DM tự hiểu thành lịch / việc

- `discord/capture.ts`: tin DM có ngày giờ rõ ràng được tạo luôn thành sự kiện / việc (giống `/nhac`, việc chỉ có ngày cũng nhắc lúc 08:00).
  - Tin trả lời có nút **↩️ Hoàn tác** và **📝 Giữ làm ghi chú** (xoá lịch / việc vừa tạo, lưu nguyên văn tin nhắn vào Hộp thư).
  - "Đủ rõ" (`shouldAutoCreate`): có tiêu đề và ngày, không có `#tag`; và hoặc ghi rõ loại ("việc: …"), hoặc có giờ / lặp lại / nhắc trước, hoặc ngày khác hôm nay. "hôm nay mệt quá" vẫn là ghi chú.
  - Vẫn lưu thành ghi chú như cũ khi: không có thời gian, có `#tag`, bắt đầu bằng `!` (dấu `!` bị bỏ), dài hơn 300 ký tự, hoặc tạo lỗi (kèm lý do).
- `quick.service.toNote()`: xoá lịch / việc và tạo ghi chú trong một transaction. Nút `quick:keep:<event|task>:<id>` đọc nguyên văn từ tin nhắn gốc mà bot trả lời (`fetchReference`); tin gốc đã bị xoá thì dùng tiêu đề.
- Cài đặt mới `dmCapture { autoCreate }` (mặc định bật). Web: thẻ **Tin nhắn DM cho bot** trong Cài đặt; tắt thì quay về cách cũ (ghi chú + nút "⏰ Thành lịch").

### Thêm: lệnh /dontin

- `discord/commands/dontin.ts` + `discord/dm-cleanup.ts`: xoá tin nhắn của bot trong DM. Phạm vi: cũ hơn hôm nay (mặc định, giữ tin hôm nay), cũ hơn 7 ngày, tất cả.
  - Bỏ qua tin đã ghim. Trả lời riêng (ephemeral), cập nhật tiến độ mỗi 20 tin.
  - Mỗi lần chạy duyệt tối đa 1.000 tin, xoá tối đa 300 tin; còn nữa thì báo chạy lại.
  - Chỉ dùng được trong DM với bot. Discord không cho bot xoá tin của người dùng trong DM, và DM không có xoá hàng loạt, nên xoá từng tin.

### Đã kiểm chứng

- `npm run typecheck` sạch; `npm test`: 176 + 301 + 50 = 527 test pass.
- Test mới: `discord/capture.test.ts` (6: quy tắc tự hiểu, tạo sự kiện thật qua service, các trường hợp vẫn lưu ghi chú, nút Giữ làm ghi chú kể cả khi tin gốc đã bị xoá), `discord/dm-cleanup.test.ts` (4: lọc tin của bot / ghim / lỗi, nhiều trang, giới hạn xoá và duyệt).
- Server thử (cổng 3999): thẻ cài đặt hiện đúng, tắt rồi lưu thì `/api/settings` trả `dmCapture.autoCreate = false`.

### Chưa làm / Lưu ý

- Chưa chạy thật trên Discord (bot tắt khi thử): tin DM, nút Giữ làm ghi chú, `/dontin` mới test bằng tin nhắn / interaction giả.
- Cần chạy `npm run discord:register` một lần để Discord thấy `/dontin`.

---

## [0.8.0] - 2026-12-20: Phase 7: đếm ngược, thói quen, tổng kết tuần, tóm tắt AI (Gemini)

Phạm vi do chủ dự án chọn: AI tóm tắt (key miễn phí của Google AI Studio), đếm ngược + tổng kết tuần, theo dõi thói quen. Nhật ký chưa làm.

### Thêm: Đếm ngược

- Sự kiện có cờ **⏳ Đếm ngược** (ô chọn trong hộp thoại sự kiện). Cột `events.countdown` (migration `0007_events_countdown.sql`).
- `events.service.countdowns()`: lần diễn ra gần nhất của từng sự kiện đếm ngược (kể cả lặp, lặp âm lịch), số ngày còn lại theo `APP_TIMEZONE`. API `GET /api/events/countdowns`.
- Web: thẻ **Đếm ngược** trên Tổng quan (`components/CountdownCard.tsx`, ẩn khi không có). Bản tin sáng có mục "⏳ Đếm ngược" (tối đa 5, từ ngày mai trở đi).
- Sửa sự kiện mà không gửi `countdown` thì giữ nguyên cờ (kể cả sửa "lần này" / "lần này và sau").

### Thêm: Thói quen

- Bảng `habits` (tên, emoji, các thứ trong tuần, ngày bắt đầu, lưu trữ) và `habit_checkins` (một dòng mỗi ngày đã làm, UNIQUE theo thói quen + ngày, xoá theo thói quen). Migration `0008_habits.sql`.
- `modules/habits/`: `habits.service.ts` (CRUD, đánh dấu / bỏ đánh dấu, thống kê khoảng ngày), `habit-streak.ts` (chuỗi ngày: ngày không có lịch không làm đứt chuỗi, làm thêm vẫn cộng; hôm nay chưa làm chưa tính trượt), `habit-message.ts`, `habits.routes.ts`.
  - API: `GET/POST /api/habits`, `PATCH/DELETE /api/habits/:id`, `PUT /api/habits/:id/checkins/:date` `{ done }`.
  - Đánh dấu bù được trong 30 ngày; bù trước ngày bắt đầu thì ngày bắt đầu lùi lại. Tối đa 20 thói quen đang theo dõi.
- Discord: lệnh `/thoiquen` (danh sách hôm nay + nút đánh dấu), nút `habit:done:<id>:<ngày>` (bấm muộn vẫn ghi đúng ngày). Tổng kết tối có mục "🔁 Thói quen hôm nay" kèm nút; bản tin sáng có một dòng thói quen hôm nay.
- Web: trang **Thói quen** (`pages/HabitsPage.tsx`, tải riêng một chunk): chuỗi hiện tại, kỷ lục, tỉ lệ 30 ngày, bảng 12 tuần bấm để đánh dấu bù; hộp thoại tạo / sửa / lưu trữ / xoá (`components/HabitDialog.tsx`); thẻ "Thói quen" trên Tổng quan (`components/HabitsCard.tsx`). Hàm thuần `lib/habitGrid.ts`.

### Thêm: Tổng kết tuần

- Loại bản tin mới `weekly`. Nhóm cài đặt `weeklyDigest { enabled, day (1 = T2 … 7 = CN), time, aiSummary }`, mặc định bật, Chủ Nhật 20:00, AI tắt.
- Nội dung 7 ngày qua (hôm nay và 6 ngày trước): việc đã xong, việc quá hạn (kèm nút ✓), thói quen (đã làm / có lịch, 🏆 khi đủ), số ghi chú mới / được sửa, Hộp thư; 7 ngày tới: lịch theo ngày, việc đến hạn; đếm ngược trong 30 ngày.
- `dispatchDue` chỉ gửi vào đúng thứ đã chọn; chống trùng bằng `digest_deliveries` như hai bản tin kia.
- `notes.service.changedBetween()`: ghi chú tạo hoặc sửa trong khoảng thời gian.
- Web Cài đặt: dòng Tổng kết tuần (thứ, giờ, ô bật AI kèm lời nhắc quyền riêng tư); xem trước / gửi thử có thêm "Tổng kết tuần". `/digest` có thêm lựa chọn này.

### Thêm: Tóm tắt bằng AI (Google Gemini)

- `modules/ai/gemini.ts`: gọi `generateContent` (REST v1beta) bằng `fetch`, key trong header `x-goog-api-key`, timeout 30 giây, bỏ phần "thought", báo lỗi tiếng Việt cho 429 / key sai / model không có / nội dung bị chặn / trả rỗng. Key không bao giờ vào URL, log hay thông báo lỗi.
- `modules/ai/weekly-prompt.ts`: prompt tiếng Việt từ việc đã xong, quá hạn, thói quen, lịch tuần tới và ghi chú (chữ thuần, mỗi ghi chú tối đa 800 ký tự, tổng tối đa 12.000 ký tự, ưu tiên ghi chú mới sửa). Chỉ dẫn hệ thống dặn coi dữ liệu là nội dung, không phải lệnh.
- `modules/ai/ai.service.ts`: `weeklySummary()` trả null khi chưa cấu hình, tuần trống (không gọi), hoặc lỗi (ghi log, bản tin vẫn gửi). Cắt còn 700 ký tự. Cache 30 phút theo nội dung prompt, nên xem trước rồi gửi không tốn 2 lượt.
- `.env`: `GEMINI_API_KEY` (bỏ trống = tắt), `GEMINI_MODEL` (mặc định `gemini-3.5-flash-lite`).
- `GET /api/system/status` có thêm `ai { configured, provider, model }`; thẻ Hệ thống trên Tổng quan hiện dòng "Tóm tắt AI".

### Sửa khác

- Test "khoá tạm sau 10 lần sai" (10 lần scrypt) được giới hạn 30 giây: chạy chung cả bộ test có lúc quá 5 giây mặc định.
- Dashboard: lộ trình Phase 7 đánh dấu xong.

### Quyết định kỹ thuật

- Gemini gọi bằng `fetch` thay vì SDK: chỉ cần một endpoint, tránh thêm dependency. Model kiểm tra trên tài liệu Gemini ngày 20/12/2026: `gemini-3.5-flash-lite` là bản ổn định, nằm trong gói miễn phí. Google đổi model thường xuyên nên cho đổi bằng `GEMINI_MODEL`, không cần sửa code.
- Không gửi `temperature` (tài liệu ghi model này bỏ qua) và không đặt `thinkingConfig` (mặc định đã ở mức tối thiểu); `maxOutputTokens` 1024 để phần "suy nghĩ" không ăn hết chỗ trả lời.
- AI tắt mặc định: gói miễn phí của Google ghi rõ nội dung có thể được dùng để cải thiện sản phẩm, nên chỉ gửi ghi chú khi chủ dự án tự bật.
- Chuỗi ngày thói quen tính từ toàn bộ lịch sử ở server (không chỉ 84 ngày gửi về web) để kỷ lục đúng.

### Đã kiểm chứng

- `npm run typecheck` sạch; `npm test`: 176 (shared) + 291 (server) + 50 (web) = 517 test pass. Prettier sạch. `npm run build` không còn cảnh báo chunk lớn.
- Test mới: đếm ngược (7), chuỗi ngày (6), habits.service (10), API thói quen (2), tin nhắn thói quen (3), nút Discord thói quen (3, interaction giả), Gemini với fetch giả (4), prompt (3), AI service (3), tổng kết tuần (4), env Gemini (1), web habitGrid (3).
- Server thử production (cổng 3999, DB tạm có sẵn dữ liệu 7.1, nên migration 0008 chạy trên DB cũ), trình duyệt trong app:
  - Tạo "Tết Nguyên Đán" lặp âm lịch có đếm ngược: thẻ Tổng quan và bản tin sáng hiện "còn 48 ngày (Thứ Bảy, 06/02/2027)".
  - Tạo 2 thói quen qua hộp thoại (hằng ngày; T2–T6), đánh dấu hôm nay, bù 2 ngày trên bảng: chuỗi 3, kỷ lục 3, 100%. Thẻ Tổng quan "Thói quen · 1/1". Bản tin sáng / tối có mục thói quen.
  - Cài đặt: đổi Tổng kết tuần sang Thứ Bảy + bật AI, lưu được; xem trước Tổng kết tuần hiện đúng. Không có key nên dòng AI báo chưa cấu hình và bản tin bỏ qua đoạn AI.

### Chưa làm / Lưu ý

- **Chưa gọi Gemini thật** (không dùng key của chủ dự án khi thử): định dạng request / response theo tài liệu và test bằng fetch giả. Lần đầu dùng: đặt `GEMINI_API_KEY`, bật AI trong Cài đặt, bấm "Xem trước" Tổng kết tuần để thử.
- **Chưa chạy thật trên Discord** (bot tắt khi thử): `/thoiquen`, nút thói quen, `/digest` loại Tổng kết tuần. Cần `npm run discord:register` một lần để Discord thấy lệnh mới và lựa chọn mới.
- Nhật ký chưa làm (không nằm trong phạm vi đã chọn).
- Giới hạn lượt gọi gói miễn phí không ghi trong tài liệu cho model này; xem tại aistudio.google.com/rate-limit. Mỗi tuần chỉ gọi khoảng 1–2 lần nên khó chạm giới hạn.

---

## [0.7.1] - 2026-12-20: Báo lỗi rõ khi trình duyệt không lưu phiên đăng nhập

Chủ dự án báo: trên VPS, đăng nhập xong trang "tải lại" về trang đăng nhập, không có thông báo gì.

### Nguyên nhân

- Thử trên VPS (`http://IP:3003`) bằng mật khẩu sai giả: trang vẫn hiện "Mật khẩu không đúng", không tải lại.
- Lỗi thật xảy ra khi **mật khẩu đúng**: `.env` trên VPS đặt `COOKIE_SECURE=true` nhưng trang mở bằng `http://`, nên trình duyệt bỏ cookie phiên.
  - Web vẫn coi là đã đăng nhập và chuyển sang trang chủ.
  - Các API sau đó trả 401, nên app đẩy về `/login` với form trống. Trông như trang tải lại và không có lỗi.

### Sửa

- `apps/web/src/lib/session.ts` (mới): `confirmSession` gọi lại `/api/auth/me` ngay sau khi đăng nhập.
  - Nếu 401: báo lỗi `SESSION_NOT_SAVED` ngay trên form đăng nhập, không chuyển trang.
  - Mở bằng `http://` tới IP/tên miền (không phải localhost): lời nhắn nói rõ `COOKIE_SECURE=true`, cách sửa (dùng `https://` hoặc đặt `COOKIE_SECURE=false`).
  - Các trường hợp khác: nhắc kiểm tra trình duyệt có chặn cookie không.
- `apps/web/src/hooks/useAuth.ts`: `useLogin` = đăng nhập + `confirmSession`.
- `docs/DEPLOY.md`: bước 2 giải thích `COOKIE_SECURE` khi dùng tạm `http://IP:port`; sửa dòng tương ứng trong bảng sự cố.

### Đã kiểm chứng

- `lib/session.test.ts`: 5 test.
- `npm run check` pass.
- Server thử production (cổng 3999, DB tạm, `COOKIE_SECURE=true`), trình duyệt trong app:
  - Sai mật khẩu: hiện "Mật khẩu không đúng".
  - Giả lập trình duyệt bỏ cookie (`/api/auth/me` gửi không kèm cookie): đứng ở `/login`, hiện lời nhắn mới.
  - Đăng nhập bình thường: vào trang Tổng quan; `/api/auth/me` trả 200.
- Chưa kiểm chứng trên VPS: cần Pull & update from Git.

---

## [0.7.1] - 2026-12-19: Không commit package-lock.json, panel cài bằng npm install

Theo yêu cầu chủ dự án: dùng `npm install` như bình thường trên panel. Kèm sửa một test phụ thuộc ngày thật.

### Sửa

- `.gitignore`: thêm `package-lock.json`; bỏ file khỏi git (`git rm --cached`), bản trên máy vẫn giữ để dev.
- `docs/DEPLOY.md`:
  - Install Command: `npm install --include=dev && npm run build` (Build Command vẫn để trống).
  - Giải thích lại, và sửa 2 dòng trong bảng sự cố về lockfile.
- `CLAUDE.md`: thêm `package-lock.json` vào danh sách không commit.
- Tên file tải về `mycelendar-YYYYMMDD.ics`: chuyển từ route vào `ics.service` (`exportFileName()`), dùng đồng hồ `now` của service thay vì ngày thật. Trước đó test `ics.routes.test.ts` chỉ pass đúng ngày 18/12 (cố định ngày trong test). Ngoài production kết quả không đổi.

### Quyết định kỹ thuật

- Agent của panel xoá `package-lock.json` trước mỗi lệnh cài bắt đầu bằng `npm `.
  - Nếu lockfile được commit, bản tạo lại trên server sẽ lệch git, và `git pull` lỗi khi cập nhật có đổi thư viện.
  - Không commit thì không còn xung đột.
- Đánh đổi: mỗi lần cài, server tính lại phiên bản thư viện theo `package.json`, nên có thể khác máy dev.

### Đã kiểm chứng

- Chép đúng các file sẽ commit (không có lockfile) sang thư mục tạm, chạy Install Command của panel với `NODE_ENV=production`.
  - `npm install --include=dev` + `npm run build`: thành công trong 103 giây.
  - 27 gói ra phiên bản mới hơn máy dev, ví dụ `typescript` 7.0.2 → 7.1.2, `croner` 11.1.0 → 11.2.0, `@tanstack/react-query` 5.108.7 → 5.108.9, `ws` 8.23.3 → 8.23.4.
  - Typecheck sạch. `npm test`: 463 test pass sau khi sửa test ngày.
- Máy dev: `npm run check` pass (176 + 245 + 42).

---

## [0.7.1] - 2026-12-19: Sửa lỗi hướng dẫn triển khai: Build Command để trống

Không đổi code. Lần tạo project đầu tiên trên panel lỗi `sh: 1: vite: not found` khi chạy Build Command `npm run build`.

### Sửa

- `docs/DEPLOY.md` bước 1: Build Command **để trống**, thêm giải thích, thêm lưu ý điền Install Command sau khi chọn Website mode. Sửa dòng `vite: not found` trong bảng sự cố.

### Quyết định kỹ thuật

- Nguyên nhân (đọc `server/routes/bots.js` của panel): lúc tạo project, Build Command được chạy qua `executor.installDeps`, giống Install Command. Agent thấy lệnh bắt đầu bằng `npm ` nên xoá `node_modules` + `package-lock.json` trước khi chạy, làm mất Vite vừa cài.
- Build Command trống thì panel bỏ qua bước build. Install Command `CI=true npm ci --include=dev && npm run build` đã tự build, cả lúc tạo lẫn lúc "Pull & update from Git".
- Form của panel đặt lại Install Command về `npm install --omit=dev` mỗi khi đổi Website mode.

### Chưa làm / Lưu ý

- Lần tạo lỗi, panel tự xoá thư mục project, nên chỉ cần tạo lại.

---

## [0.7.1] - 2026-12-19: Sửa hướng dẫn triển khai theo mã nguồn bot-panel

Không đổi code. Viết lại `docs/DEPLOY.md` bước 1–7 sau khi đọc mã nguồn bot-panel (form tạo project, agent cài đặt, luồng cập nhật).

### Sửa

- Bước 1: tên trường đúng như form "New project" của panel (Project Type, Website mode, Source Type, Client / Owner ID, Project ID, Customer project: tắt, API Port (PM2), Max Memory…).
- Install Command đổi thành `CI=true npm ci --include=dev && npm run build`:
  - lệnh bắt đầu bằng `npm ` thì agent xoá `node_modules` + `package-lock.json` trước khi cài;
  - "Pull & update from Git" của loại API only không chạy Build Command.
- Bước 2: `DISCORD_TOKEN` để trống tới khi chuyển dữ liệu xong. `WEBHOOK_BACKUP` phải là webhook đang dùng ở máy cá nhân.
- Bước 4: dán link tin nhắn backup (danh sách bản sao lưu lưu riêng ở từng server, trên VPS sẽ trống). Dừng `npm run dev` ở máy cá nhân trước khi khôi phục.
- Bước 5 mới: bật bot trên VPS sau khi tắt bot ở máy cá nhân.
- Bước 3, 6, 7 và bảng sự cố: tên nút / tab thật (Add custom domain + SSL, Custom nginx config, Environment, Logs, Restart instance, Pull & update from Git), thêm 2 sự cố về Install Command.
- Bước 0.4: mục "Log & backup channels" chỉ có ở Customer project.

### Đã kiểm chứng

- `npm ci --dry-run`: lockfile khớp `package.json`.
- Lockfile có sẵn gói native Linux (`@rolldown/binding-linux-x64-gnu`, `@esbuild/linux-x64`, `lightningcss-linux-x64-gnu`, `@tailwindcss/oxide-linux-x64-gnu`).

### Chưa làm / Lưu ý

- Chưa chạy thật trên panel: các bước đối chiếu theo mã nguồn, không phải giao diện đang chạy.

---

## [0.7.1] - 2026-12-19: Khởi tạo git, đưa code lên GitHub

Không đổi code. Project thành repo git, nhánh `main`, remote `https://github.com/TruongDuyKhai/MyCalendar.git`.

### Thêm

- `.gitattributes`: `* text=auto eol=lf` (+ ảnh là binary).

### Sửa

- `docs/DEPLOY.md` bước 0.1: tên repo, cách dùng deploy key của panel cho repo riêng tư (`git@github.com-<tên key>:TruongDuyKhai/MyCalendar.git`), Repo URL cho repo công khai.
- `docs/PLAN.md`: phần còn lại của Phase 6.

### Quyết định kỹ thuật

- Git trên Windows đang bật `core.autocrlf=true`, nên checkout sẽ đổi file sang CRLF. Dự án dùng LF (`.editorconfig`, Prettier). `.gitattributes` giữ LF ở mọi máy, để `prettier --check` không báo lỗi sau khi clone.
- Repo riêng tư dùng SSH deploy key chỉ đọc do panel tạo (trang GitHub Keys), không dùng token cá nhân.

### Đã kiểm chứng

- `.gitignore` loại đúng `.env`, `data/`, `restore/`, `apps/web/dist`, `node_modules`. Commit đầu có 242 file.
- Quét các file sắp commit:
  - không có token bot Discord, hash mật khẩu, địa chỉ email, đường dẫn máy cá nhân hay ID Discord;
  - webhook duy nhất là webhook giả trong `test/fake-discord.ts`.

### Chưa làm / Lưu ý

- CHANGELOG có nhắc tên server Discord "KhaiDev" (không phải bí mật).
- Repo công khai thì ai cũng đọc được code (không có bí mật trong code). Muốn riêng tư: GitHub → Settings → Change visibility, rồi dùng deploy key như DEPLOY.md.

---

## [0.7.1] - 2026-12-18: Sao lưu & khôi phục giống template-discord-bot

Thay toàn bộ cơ chế sao lưu file cục bộ của v0.7.0 bằng cơ chế của `template-discord-bot` (cùng định dạng file), để bot-panel và các bot khác khôi phục theo cùng một cách.

### Thêm

- Sao lưu lên Discord qua webhook (`apps/server/src/modules/backup/backup.service.ts`, viết lại).
  - Cấu hình bằng `WEBHOOK_BACKUP` và `BACKUP_INTERVAL_HOURS` (mặc định 1).
  - Lần đầu chạy 1 phút sau khi khởi động, sau đó lặp theo giờ.
  - Mỗi lượt gửi một tin nhắn gồm `env.txt` + database (`VACUUM INTO` → gzip → mảnh 9 MB, tối đa 9 mảnh).
  - Tên file: `<UTC YYYYMMDD-HHmm>__<hash8>__000-of-001.gz`.
  - Lỗi chỉ ghi log, server vẫn chạy. Danh sách 100 bản gần nhất lưu ở `data/backup-index.json`.
- `modules/backup/archive.ts`: đóng gói, gom nhóm, ghép và kiểm tra checksum (thuần, có test).
- `modules/backup/restore.ts`: `restoreFromDir` chạy ở đầu `index.ts`, trước `loadEnvFile()`.
  - Lấy bản mới nhất trong `restore/`.
  - Thiếu mảnh, checksum sai hoặc không phải database MyCelendar → không đụng gì.
  - Hợp lệ → database cũ (kèm `-wal`/`-shm`) thành `*.bak-<ts>`, `.env` cũ thành `.env.bak-<ts>` (chỉ khi có `env.txt`), rồi xoá file nguồn.
  - Đổi tên hỏng giữa chừng thì hoàn tác.
- API `/api/backups` (`backup.routes.ts`, viết lại):
  - `GET` trạng thái (cấu hình, lần gần nhất / lần tới, 20 bản gần đây, bản đang chờ, kết quả khôi phục lúc khởi động);
  - `POST /run` sao lưu ngay;
  - `POST /stage` tải một tin nhắn backup (link hoặc ID) qua webhook, kiểm tra rồi đặt vào `restore/`; mặc định không lấy `.env`;
  - `DELETE /pending` huỷ bản đang chờ.
- Web, trang Dữ liệu (`DataPage.tsx`): thẻ "Sao lưu & khôi phục" mới.
  - Có cảnh báo khi chưa đặt webhook.
  - Có lịch chạy, lần gần nhất và nút **Sao lưu ngay**.
  - Danh sách bản kèm link Discord và nút **Khôi phục…** (xác nhận 2 bước, ô "Khôi phục cả .env" mặc định tắt).
  - Có ô dán link tin nhắn, banner bản đang chờ (danh sách file, lý do sẽ không khôi phục, **Khởi động lại ngay** / **Huỷ khôi phục**) và kết quả khôi phục lần khởi động này.
- Test:
  - `archive.test.ts` (7);
  - `restore.test.ts` (8);
  - `backup.service.test.ts` (6, dùng webhook giả `test/fake-discord.ts`);
  - `backup.routes.test.ts` (3).

### Sửa

- `config/env.ts`: thêm `WEBHOOK_BACKUP` (kiểm tra đúng dạng URL webhook Discord) và `BACKUP_INTERVAL_HOURS`; bỏ `BACKUP_DIR`.
- `config/paths.ts`: thêm `RESTORE_DIR`, `BACKUP_TMP_DIR`.
- `context.ts`, `index.ts`: nối service mới (`start()` sau scheduler, `stop()` khi tắt).
- `test/helpers.ts`: tuỳ chọn `backup: { webhookUrl, fetch, dir }`.
- `packages/shared/src/schemas/data.ts`: kiểu mới `BackupStatusDto`, `BackupEntryDto`, `BackupRunDto`, `PendingRestoreDto`, `RestoreResultDto`, `backupStageSchema`.
- Web: `lib/api.ts` (`backups.status/run/stage/clearPending`), `hooks/useData.ts` (`useBackupStatus` tự làm mới, `useRunBackup`, `useStageBackup`, `useClearPending`).
- `.env.example`, `.gitignore` (`restore/`, `backup-tmp/`, `*.bak-*`).
- Tài liệu: `docs/DEPLOY.md` (cách chuyển dữ liệu sang VPS, mục Sao lưu & khôi phục, sự cố thường gặp, `client_max_body_size` giảm còn 12m vì chỉ còn nhập .ics cần), `ARCHITECTURE.md`, `PLAN.md`, `README.md`, `CLAUDE.md`.

### Xoá

- Sao lưu file cục bộ `data/backups/`, job `daily-backup` 03:30, nhóm cài đặt `backup` (giữ N bản, gửi qua Discord DM).
- Tải file sao lưu về, gửi qua DM, khôi phục bằng tải lên file `.db`, `applyPendingRestore`.
- `files` trong `Notifier` (không còn dùng).

### Quyết định kỹ thuật

- Giữ đúng định dạng của template, không đổi tên hay cấu trúc, để bot-panel đọc được bản sao lưu.
  - Bot-panel tự tạo kênh backup và điền `WEBHOOK_BACKUP`; tính năng rollback của panel dùng đúng định dạng này.
- Khôi phục chỉ xảy ra lúc khởi động, qua `restore/`. Web chỉ "chuẩn bị" (đặt file vào `restore/`), không thay database khi đang chạy.
- Webhook chỉ đọc được tin do chính nó gửi. Tin của webhook khác thì khôi phục thủ công qua `restore/`; web báo rõ điều này.
- Không khôi phục `.env` từ web trừ khi tick: bản từ máy khác (dev) có thể ghi đè cấu hình production.
- Danh sách bản lưu trong file JSON ngoài database, nên khôi phục một bản cũ không xoá mất lịch sử sao lưu.
- Đường dẫn database lúc khôi phục: `DATABASE_PATH` của tiến trình → trong `env.txt` → `.env` → mặc định. Đọc bằng `util.parseEnv`, không dùng dotenv.

### Đã kiểm chứng

- `npm run typecheck` sạch (3 workspace). `npm test`: shared 176, server 245, web 42 (463 test).
- Prettier sạch, `npm run build` ok.
- Chạy thật bản production trên port 3999, database tạm, không có webhook:
  - "Sao lưu ngay" → 503 NOT_CONFIGURED;
  - tạo bản sao lưu đúng định dạng vào `restore/` → web hiện bản đang chờ;
  - khởi động lại → dữ liệu quay về đúng lúc sao lưu (sự kiện thêm sau đó biến mất), bản cũ `mycelendar.db.bak-…` (kèm `-wal`/`-shm`), `restore/` trống, web hiện kết quả;
  - bản 4 mảnh thiếu mảnh 001 → log "thiếu mảnh 001 (cần đủ 4 mảnh)", không thay gì, web nêu lý do và tắt nút khởi động lại;
  - "Huỷ khôi phục" xoá các mảnh.
- Kiểm tra trình duyệt (desktop + điện thoại) cả trạng thái có webhook, bằng phản hồi API giả lập: danh sách bản, xác nhận khôi phục, hiển thị lỗi.
- `.env` và `data/` thật không bị thay đổi.
- Thử với webhook Discord thật (2026-12-19, máy cá nhân, `npm run dev`):
  - 4 tin sao lưu (2 tự động, 2 thủ công), mỗi tin `env.txt` + 1 mảnh, có link tin nhắn;
  - chọn khôi phục trên web (kèm `.env`) → file vào `restore/` → khởi động lại → log "Đã khôi phục…", `restore/` trống;
  - bản cũ `mycelendar.db.bak-…` (kèm `-wal`/`-shm`) và `.env.bak-…` được giữ lại;
  - `integrity_check` ok, số sự kiện / ghi chú / việc trước và sau khôi phục khớp nhau.

### Chưa làm / Lưu ý

- Kênh sao lưu nhận cả `.env` (token bot, hash mật khẩu): chỉ để riêng tư.
- Không tự xoá `*.bak-*` sau khi khôi phục.
- `.env` cũ có `BACKUP_DIR` thì cứ để: biến này bị bỏ qua.

---

## [0.7.0] - 2026-12-18: Phase 6: Triển khai & dữ liệu

### Thêm

- **Sao lưu & khôi phục** (`apps/server/src/modules/backup/`)
  - `backup.service.ts`:
    - chụp database bằng backup API của SQLite (an toàn khi đang chạy) vào `BACKUP_DIR` (mặc định `data/backups`), tên `mycelendar-YYYYMMDD-HHmmss-<loại>.db`;
    - dọn bản cũ: bản tự động giữ N bản theo cài đặt (mặc định 14), bản "Thủ công" và "Trước khi khôi phục" giữ 10 bản mỗi loại;
    - khôi phục 2 bước: kiểm tra file (đầu file SQLite, `integrity_check`, có bảng của MyCelendar, không thuộc phiên bản mới hơn code) rồi để chờ thành `restore-pending.db`. Lần khởi động sau, `applyPendingRestore` chụp database hiện tại thành bản "Trước khi khôi phục" rồi mới thay.
  - Job `daily-backup` lúc 03:30 mỗi ngày (`scheduler/jobs/backup.ts`): sao lưu, dọn bản cũ, gửi file qua Discord DM theo cài đặt (tắt / hằng tuần vào Chủ nhật / hằng ngày). File lớn hơn 9,5 MB thì chỉ gửi thông báo.
  - API `/api/backups` (`backup.routes.ts`):
    - `GET` danh sách, `POST` sao lưu ngay;
    - `GET /:name` tải về, `POST /:name/send` gửi qua Discord, `POST /:name/restore` khôi phục từ bản có sẵn;
    - `POST /restore` tải file .db lên (tối đa 200 MB), `DELETE /restore` huỷ khôi phục đang chờ.
  - `POST /api/system/restart`: server tự tắt để pm2 bật lại. Chỉ hoạt động khi chạy dưới pm2 (nhận biết qua biến `pm_id`).
  - Cài đặt mới, nhóm `backup` `{ keep: 1–90, discord: off | weekly | daily }` (shared `schemas/settings.ts`); biến `BACKUP_DIR` trong `.env`.
  - Notifier gửi được file đính kèm (`NotifyMessage.files`).
- **Lịch ICS** (`apps/server/src/modules/ics/`)
  - `ics-format.ts`: đọc / ghi định dạng iCalendar (escape, gấp dòng 75 byte an toàn với UTF-8, mở dòng, tham số có ngoặc kép).
  - `ics-write.ts`: xuất sự kiện thành VEVENT.
    - RRULE cho lặp ngày / tuần / tháng / năm, kể cả "thứ X tuần cuối", ngày 29–31 và 29/2;
    - EXDATE, VALARM theo nhắc trước, VTIMEZONE cho múi giờ cố định;
    - lặp âm lịch được liệt kê từng lần (từ 1 năm trước đến 3 năm sau).
  - `ics-import.ts`: chuyển file .ics (Google Calendar, Outlook…) thành sự kiện.
    - TZID: tên IANA, tên múi giờ Windows;
    - RRULE hỗ trợ được thì giữ, không thì chỉ nhập lần đầu (kèm ghi chú);
    - EXDATE và lần sửa riêng (RECURRENCE-ID), sự kiện đã huỷ, VALARM thành nhắc trước, DURATION.
  - `ics.service.ts`:
    - xuất file;
    - link đăng ký bí mật (token 32 byte, so sánh hằng thời gian, đổi / tắt được);
    - nhập có xem trước (`dryRun`), không tạo trùng (cột mới `events.ics_uid` UNIQUE), tối đa 3000 sự kiện mỗi lần, tạo trong một transaction.
  - API `/api/ics`: `GET/POST/DELETE /feed`, `GET /export`, `POST /import`. Route công khai `GET /ics/<token>.ics` (nằm ngoài `/api`, chỉ cần token).
  - DB: cột `events.ics_uid` + chỉ mục UNIQUE (migration `drizzle/0006_events_ics_uid.sql`, chỉ thêm cột); nguồn sự kiện mới `ics`.
- **Web**: trang **Dữ liệu** (`pages/DataPage.tsx`, mục 💾 trên menu)
  - Sao lưu & khôi phục:
    - cài số bản giữ lại và chế độ gửi qua Discord;
    - danh sách bản sao lưu, mỗi bản có **Tải về**, **Gửi Discord**, **Khôi phục…** (xác nhận 2 bước, không dùng hộp thoại của trình duyệt);
    - khôi phục từ file .db;
    - khung "Đang chờ khôi phục": nút **Khởi động lại ngay** khi chạy dưới pm2 (chờ server lên lại rồi tải lại trang), nếu không thì hướng dẫn; nút **Huỷ khôi phục**.
  - Đăng ký lịch:
    - tạo link, nút **Chép**, hướng dẫn cho Google Calendar và iPhone;
    - cảnh báo khi đang mở web bằng địa chỉ trên máy;
    - **Đổi link…** (có xác nhận), **Tắt link**, nút **Tải file .ics**.
  - Nhập .ics:
    - chọn file, tuỳ chọn "Bỏ qua sự kiện đã qua" và "dùng nhắc mặc định";
    - xem trước từng sự kiện (Mới / Đã có / Đã qua / Đã huỷ / Lỗi) rồi mới nhập.
  - Hộp thoại sự kiện ghi "Nhập từ file .ics". Tổng quan đánh dấu Phase 6 xong và thêm dòng Phase 7. Lỗi 413 từ nginx có thông báo dễ hiểu.
  - `hooks/useData.ts`, `api.backups`, `api.ics`, `api.system.restart`; shared `formatBytes` ("1,2 MB").
- **Triển khai**: `docs/DEPLOY.md` hướng dẫn chạy trên bot-panel.
  - Loại project "Website → API only": pm2 + nginx + certbot, domain HTTPS.
  - Các bước: file `.env` production, chuyển dữ liệu từ máy đang chạy, chỉ chạy bot ở một nơi, kiểm tra sau triển khai, cập nhật phiên bản, sự cố thường gặp.

### Sửa

- `npm start` thành `node --import tsx apps/server/src/index.ts`: một tiến trình, nhận tín hiệu tắt trực tiếp, hợp với pm2. `tsx` chuyển sang `dependencies` của server.
- `.env.example`: thêm `BACKUP_DIR`, ghi chú khi chạy sau nginx và về `COOKIE_SECURE`.
- `quick.service.ts`: kiểu nguồn của việc cần làm tách riêng (`TaskSource`) vì sự kiện có thêm nguồn `ics`.
- Phiên bản 0.7.0.

### Quyết định kỹ thuật

- **Chạy trên bot-panel thay vì Cloudflare Tunnel / Windows service** (theo lựa chọn của chủ dự án). Panel đã quản lý VPS bằng pm2 + nginx + certbot và gắn được domain. Loại "Website → API only" khớp mô hình một tiến trình phục vụ cả web lẫn API; HTTPS do certbot cấp.
- **Sao lưu bằng `sqlite.backup()`** thay vì chép file: an toàn khi database đang ghi (chế độ WAL), không phải dừng server.
- **Khôi phục lúc khởi động** thay vì thay database đang mở: scheduler, bot và phiên đăng nhập đều đang dùng kết nối, không phải đóng / mở lại giữa chừng.
  - Luôn tạo bản "Trước khi khôi phục" nên lỡ tay vẫn quay lại được.
  - Từ chối file của phiên bản mới hơn (có migration mà code hiện tại không biết).
- **Gửi bản sao lưu qua Discord DM** (mặc định hằng tuần): có bản nằm ngoài VPS mà không cần thêm dịch vụ lưu trữ.
- **Link ICS dùng token bí mật trong đường dẫn**, vì ứng dụng lịch không gửi được cookie đăng nhập.
  - Token lưu trong bảng settings (khoá `internal:icsFeed`), không trả qua API cài đặt.
  - Đổi link thì link cũ hết hiệu lực.
- **Lặp âm lịch được liệt kê từng lần khi xuất**: RRULE không biểu diễn được âm lịch.
- **Nhập ICS chống trùng theo UID** (cột `ics_uid`). Lần sửa riêng của một chuỗi lặp thành sự kiện riêng, ngày đó bị bỏ khỏi chuỗi gốc.

### Đã kiểm chứng

- `npm run check`: typecheck 3 workspace pass. Prettier sạch.
- Test:
  - shared 176 (thêm `formatBytes`, case cài đặt backup);
  - server 233 (thêm 29: backup service 9, route backup 3, ICS 15, route ICS 2);
  - web 42.
- Chạy production thật (`node --import tsx`, port 3999, database và thư mục sao lưu tạm, Discord tắt):
  - tạo 3 sự kiện thử (thường, lặp T2/T4, giỗ âm lịch), sao lưu, tải về đúng file;
  - xuất .ics: lặp T2/T4 ra `RRULE:FREQ=WEEKLY;BYDAY=MO,WE`, giỗ âm lịch liệt kê từng năm (25/12/2026, 14/12/2027, 01/01/2029…);
  - link đăng ký công khai trả `text/calendar`, token sai trả 404;
  - nhập .ics: xem trước 1 mới, nhập được 1, nhập lại thì là 1 "Đã có";
  - khôi phục: đặt chờ, khởi động lại, log "Đã khôi phục database", dữ liệu về đúng bản sao lưu, bản "Trước khi khôi phục" giữ cả sự kiện nhập sau đó;
  - giả lập pm2 (`pm_id`): `POST /api/system/restart` trả 200 và server tự tắt; khi không có pm2 thì trả 400.
- Trình duyệt trong app, trang Dữ liệu:
  - xác nhận khôi phục 2 bước, khung chờ khôi phục, Huỷ khôi phục;
  - tạo link đăng ký (hiện cảnh báo localhost);
  - nhập file .ics mẫu: 3 mới, 1 đã qua, ghi chú "Quy tắc lặp chưa hỗ trợ (BYSETPOS)";
  - sự kiện nhập vào hiện "Nhập từ file .ics";
  - giao diện điện thoại ổn (đã sửa nút "Tải file .ics" bị xuống dòng).

### Chưa làm / Lưu ý

- **Chưa triển khai thật lên panel**: project chưa là repo git, mà panel cần Repo URL. Cần tạo repo riêng tư, push, rồi làm theo `docs/DEPLOY.md`.
- Chưa thử gửi bản sao lưu qua Discord thật (test dùng notifier console; `sendToOwner` có test riêng).
- Chưa thử đăng ký link .ics từ Google Calendar / iPhone thật: cần domain HTTPS.
- Trên panel phải tự thêm `client_max_body_size` cho nginx (mặc định 1 MB). Nếu không, khôi phục hoặc nhập file lớn sẽ bị lỗi 413.
- Khi bot chạy trên VPS, phải tắt bot ở máy cá nhân (để trống `DISCORD_TOKEN`), nếu không sẽ nhắc trùng.
- Nhập ICS chưa hỗ trợ RRULE có BYSETPOS, nhiều BYMONTHDAY, BYHOUR… và RDATE: những sự kiện này chỉ nhập lần đầu, kèm ghi chú.
- `npm audit` báo 4 lỗ hổng mức trung bình ở `esbuild` 0.18 (đi kèm `drizzle-kit`, chỉ dùng khi sinh migration, không chạy trong server).

---

## [0.6.0] - 2026-12-18: Phase 5: Nhập tự nhiên tiếng Việt

### Thêm

- **Shared**
  - `nl/quick-parse.ts`: bộ hiểu câu `parseQuick(câu, { now, kind? })`. Kết quả gồm tiêu đề, loại (sự kiện / việc), ngày, giờ, giờ kết thúc, thời lượng, nhắc trước, lặp, ngày âm, địa điểm, vị trí các cụm đã hiểu (`spans`) và cảnh báo. Hiểu được:
    - ngày: hôm nay / mai / mốt / ngày kia, thứ 6 (này / tới / tuần sau), cn, 25/12, 5/1/2027, 2027-01-05, "ngày 20 tháng 12", "ngày 3 tháng sau", đầu / giữa / cuối tuần · tháng, "3 ngày nữa";
    - âm lịch: "10/3 âm", "rằm tháng 8", "mùng 1 âm", "mùng 5 tháng giêng âm lịch";
    - giờ: 9h, 9h30, 9g15, 15:30, "9 giờ 30 phút", 9 rưỡi, "9h kém 15", 3pm, "lúc 7 tối", buổi đứng riêng ("tối mai" = 19:00, kèm cảnh báo);
    - tương đối: "30 phút nữa", "nửa tiếng nữa", "sau 15 phút";
    - khoảng: "9h-11h", "từ 9h đến 11h30", "2-4h chiều", "22h-1h" (qua đêm), "24/12 - 26/12", "28-30/12";
    - thời lượng: "trong 2 tiếng", "kéo dài 1 tiếng rưỡi", "mất 45 phút", "1-2 tiếng";
    - nhắc: "nhắc trước 30 phút", "báo trước 1 ngày", "nhắc 15 phút trước", "nhắc đúng giờ";
    - lặp: mỗi sáng / hằng ngày, "thứ 2, 4, 6 hằng tuần", "mỗi t3 t5", các ngày thường, mỗi cuối tuần, "mỗi 2 tuần", "2 ngày 1 lần", hằng tháng / năm (kể cả âm lịch), mỗi rằm, "10 lần", "đến 31/12";
    - loại: tiền tố "việc:", "lịch:", "todo", "event", "nhắc tôi …"; hạn chót ("hạn", "deadline", "trước 17h") → việc;
    - địa điểm: "ở / tại / @ …" (chỉ với sự kiện).
    - Gõ không dấu cũng hiểu ("mai 9h hop nhom", "thu 6 tuan sau"); riêng từ dễ nhầm khi bỏ dấu (tôi / tối, một / mốt, sang / sáng) thì không đoán bừa.
  - `nl/quick-payload.ts`: `quickEventPayload` (sự kiện có giờ mặc định 60 phút, cả ngày, nhiều ngày) và `quickTaskInput` (việc: nhắc đúng giờ hạn; tuỳ chọn `remindDateOnly` nhắc 08:00 cho việc chỉ có ngày). `parseDatePhrase` cho ô "ngày" chỉ gồm một cụm ngày.
  - `schemas/quick.ts`: `quickInputSchema` `{ text ≤ 300 ký tự, kind?: auto | event | task }`, `QuickCreateResult`, câu mẫu.
  - `wall-date.ts`: `addWallMinutes`, `addWallMonths`.
- **Server**
  - `modules/quick/quick.service.ts`: `create` (hiểu câu rồi tạo qua events / tasks service), `createFromNote` (hiểu ghi chú DM, lấy giờ tạo ghi chú làm "bây giờ", tạo xong xoá ghi chú trong cùng transaction), `preview`, `undo`. Thêm vào `context.ts`.
  - API `POST /api/quick` (`quick.routes.ts`).
  - Discord:
    - lệnh **`/nhac noi-dung: [loai:]`** (`commands/nhac.ts`): trả lời kèm tóm tắt, ngày âm, cảnh báo và nút **↩️ Hoàn tác**;
    - tin lưu nhanh qua DM có thêm nút **⏰ Thành lịch / Thành việc · <thời gian>** khi câu có ngày giờ (`capture.ts`, `components/quick-buttons.ts`, `quick-format.ts`).
  - `lib/vn-datetime.ts`: ô ngày của `/event add`, `/task add`, `/amlich` hiểu thêm "thứ 6 tuần sau", "cuối tháng", "rằm tháng 8"…
- **Web**
  - `components/QuickInput.tsx`, gắn trên đầu mọi trang (`Layout.tsx`):
    - gõ câu là thấy xem trước: tô màu phần đã hiểu, các chip 📅 🕘 🔁 🔔 📍 🌙, cảnh báo, lý do chưa tạo được;
    - chọn loại Tự đoán / Sự kiện / Việc (trang Việc cần làm mặc định là Việc);
    - Enter để tạo, sau đó có **Xem** và **Hoàn tác**;
    - Ctrl+K (⌘K) để nhảy vào ô, Esc để xoá.
  - `lib/quickPreview.ts` (hàm thuần, có test), `hooks/useQuick.ts`, `api.quick.create`.
  - Trang Lịch nhận `?date=YYYY-MM-DD` để nhảy tới ngày.
  - Tổng quan đánh dấu Phase 5 xong.

### Xoá

- Ô "Thêm việc…" cũ trên trang Việc cần làm: ô nhập nhanh chung thay thế.

### Quyết định kỹ thuật

- **Bộ hiểu câu nằm ở `@mc/shared`, là hàm thuần nhận "bây giờ" từ ngoài**: web xem trước và server tạo thật ra cùng một kết quả, test không phụ thuộc đồng hồ. Server vẫn kiểm tra lại toàn bộ bằng schema của sự kiện / việc.
- **Luật regex theo thứ tự, cụm nào khớp thì "ăn" đi**, phần còn lại là tiêu đề. Đơn giản, dễ thêm luật, không cần thư viện NLP. Thứ tự: loại → nhắc → lặp → khoảng ngày → khoảng giờ → tương đối → thời lượng → ngày → giờ → buổi → hạn chót → địa điểm.
- **Đoán loại**:
  - có giờ, khoảng, thời lượng hoặc buổi → sự kiện;
  - có "nữa" (30 phút nữa) hoặc hạn chót → việc;
  - chỉ có ngày → việc, trừ khi lặp hằng năm, âm lịch hoặc nhiều ngày;
  - người dùng luôn ép được loại.
- **Không đoán bừa**:
  - "Mai" viết hoa giữa câu là tên người;
  - "3h" không ghi buổi được giữ là 03:00, kèm gợi ý ghi "3h chiều";
  - "22h trực đêm" giữ chữ "đêm" trong tiêu đề;
  - "tháng sau" là tháng tới, không phải "tháng sáu".
- **Thời gian đã qua**: chỉ có giờ mà giờ đó đã qua thì lấy ngày mai. Thứ trong tuần trùng hôm nay mà đã qua giờ thì lấy tuần sau.
- **`/nhac` và nút ⏰ nhắc cả việc chỉ có ngày (08:00)**: gõ "nhắc" là muốn được nhắc. Ô web thì chỉ nhắc khi có giờ hoặc ghi "nhắc trước".

### Đã kiểm chứng

- `npm run check`: typecheck 3 workspace pass. Test: shared 175 (thêm 131 case bộ hiểu câu), server 204 (thêm service, route, định dạng Discord, ô ngày), web 42 (thêm xem trước). Prettier sạch.
- Chạy production thật (port 3999, DB tạm, Discord tắt): `POST /api/quick` tạo đúng sự kiện / việc, câu thiếu nội dung trả 400 kèm hướng dẫn.
- Trình duyệt trong app:
  - gõ "thứ 6 tuần sau 14h30 đi khám ở BV Bạch Mai nhắc trước 1 tiếng" thì xem trước đúng (tô màu + chip), Enter tạo sự kiện 25/12 14:30;
  - **Xem** nhảy lịch tới tháng 12, **Hoàn tác** xoá đúng;
  - Ctrl+K hoạt động, trang Việc mặc định loại Việc;
  - giao diện điện thoại ổn, không lỗi console.
- Discord thật (kênh riêng trong server KhaiDev):
  - `/nhac [Thử] mai 9h họp nhóm ở phòng 301 nhắc trước 30 phút` tạo sự kiện #4 (19/12 09:00–10:00, nhắc trước 30 phút, 📍), Hoàn tác xoá được;
  - `/nhac [Thử] nộp báo cáo hạn thứ 6 tuần sau` tạo việc #3 (hạn 25/12, nhắc 08:00), Hoàn tác xoá được;
  - DM "[Thử] mai 8h đi chợ" hiện nút **⏰ Thành lịch · Ngày mai 08:00**, bấm thì tạo sự kiện #5 và xoá ghi chú, Hoàn tác xoá được.
  - Đã kiểm tra DB thật (chỉ đọc): không còn mục thử nào.

### Chưa làm / Lưu ý

- **Chế độ đăng ký lệnh Discord**: lúc làm phiên bản này, `.env` có `DISCORD_GUILD_ID` (file được sửa lúc 22:47 ngày 17/12, sau 0.5.1), nên lần đăng ký đầu tiên đưa 9 lệnh về riêng server KhaiDev và gỡ lệnh global. Theo yêu cầu của chủ dự án, đã để trống lại `DISCORD_GUILD_ID` và chạy lại `npm run discord:register`: "Đã đăng ký 9 lệnh global", "Đã gỡ 9 lệnh riêng của server KhaiDev". Đã thử `/nhac [Thử] 2 tiếng nữa uống nước` trong DM: tạo việc #4 (hôm nay 04:43, nhắc 04:43), Hoàn tác xoá được.
- Bộ hiểu câu dựa trên luật nên vẫn có câu lạ không hiểu đúng; phần không hiểu nằm lại trong tiêu đề, xem trước trên web giúp thấy trước khi tạo. Chưa hiểu: số viết bằng chữ ngoài các số thông dụng (một… mười, mười lăm, hai mươi, ba mươi, bốn lăm, nửa), "thứ 2 đầu tiên của tháng".
- Ô nhập nhanh chưa có lịch sử / gợi ý tự hoàn thành; Hoàn tác sau nút ⏰ không khôi phục lại ghi chú.

---

## [0.5.1] - 2026-12-17: Lệnh Discord dùng được trong DM

### Sửa

- `apps/server/scripts/register-commands.ts`: mỗi chế độ đăng ký gỡ bộ lệnh của chế độ còn lại để lệnh không hiện trùng.
  - Đăng ký global (không có `DISCORD_GUILD_ID`): gỡ lệnh riêng còn sót ở các server bot đang ở. Server nào không đọc được thì chỉ cảnh báo, chạy tiếp.
  - Đăng ký theo server: gỡ lệnh global.
- `.env` của chủ dự án: để trống `DISCORD_GUILD_ID` (trước là ID server KhaiDev), lệnh chuyển sang global.
- `.env.example`, README: khuyên để trống `DISCORD_GUILD_ID`, giải thích hai chế độ.
- Phiên bản 0.5.1.

### Quyết định kỹ thuật

- **Global là mặc định nên dùng**: bot chỉ phục vụ một người, chỗ dùng tự nhiên nhất là DM. Mọi lệnh đã khai báo `setContexts(Guild, BotDM)`. Đăng ký global giờ có hiệu lực gần như ngay, không còn phải chờ tới 1 giờ.
- **Tự gỡ chế độ còn lại** thay vì thêm cờ dòng lệnh: chuyển qua lại chỉ cần sửa `.env` rồi chạy lại một lệnh, không để sót lệnh cũ.

### Đã kiểm chứng

- Typecheck server pass, Prettier sạch.
- Chạy thật `npm run discord:register`: "Đã đăng ký 8 lệnh global", "Đã gỡ 8 lệnh riêng của server KhaiDev".
- Discord thật: gõ được `/today` trong DM với bot (tiêu đề "Hôm nay · Thứ Năm, 17/12 · 9/11 âm"). Trong server, `/amlich` chỉ còn một mục của My Calendar, không trùng.

### Chưa làm / Lưu ý

- Script đăng ký không có test tự động (chỉ gọi API Discord); đã chạy thật như trên.
- Muốn quay lại chế độ theo server: đặt lại `DISCORD_GUILD_ID` rồi chạy `npm run discord:register`.

---

## [0.5.0] - 2026-12-17: Phase 4: Lặp lại & âm lịch

### Thêm

- **Shared**
  - `wall-date.ts`: lịch dương thuần cho chuỗi `YYYY-MM-DD` (số ngày Julius, thứ ISO, cộng / trừ ngày, tên thứ tiếng Việt).
  - `lunar.ts`: âm lịch Việt Nam (thuật toán Hồ Ngọc Đức, múi giờ +7): `solarToLunar`, `lunarToSolar` (có `clamp` ngày 30), `nextSolarOfLunar`, `leapMonthOf`, `canChiOfYear` / `canChiOfDay`, tên tháng / ngày ("Rằm tháng Tám năm Bính Ngọ").
  - `holidays.ts`: ngày lễ dương + âm (Tết, Giỗ Tổ, Trung thu, Vu Lan, Ông Công Ông Táo, Giao thừa…), cờ ngày nghỉ, `holidaysOn`, `upcomingHolidays`.
  - `schemas/recurrence.ts`: quy tắc lặp (ngày / tuần chọn thứ / tháng theo ngày hoặc "thứ X tuần n, cuối" / năm, mỗi N, âm lịch tháng / năm, kết thúc theo ngày hoặc số lần), `occurrenceDates`, `nextOccurrenceDate`, `isOccurrenceDate`, `describeRecurrence` ("Hằng tuần vào Thứ Hai, Thứ Tư · 5 lần"), mẫu lặp nhanh `REPEAT_PRESETS` + `presetOf`.
  - `EventDto` có thêm `recurrence`, `exdates`, `occurrenceDate`, `series`; `EVENT_EDIT_SCOPES` (Chỉ lần này / Lần này và các lần sau / Tất cả các lần). `TaskDto` / `taskInputSchema` có `recurrence`.
- **Server**
  - DB: cột `events.recurrence`, `events.exdates`, `tasks.recurrence` (migration `drizzle/0005_recurrence.sql`, chỉ thêm cột).
  - `modules/events/occurrences.ts`: bung các lần diễn ra theo khoảng thời gian. `events.service`: truy vấn gộp sự kiện thường + các lần của sự kiện lặp, `updateOccurrence` / `removeOccurrence` (this / following / all). API `PUT|DELETE /api/events/:id?occurrence=&scope=`.
  - Nhắc lịch cho từng lần của sự kiện lặp (tin nhắc ghi giờ của lần đó).
  - Việc lặp: xong thì tự tạo việc ở hạn kế tiếp, giờ nhắc dời theo (`tasks.updateWithNext`, `complete()` trả thêm `next`).
  - Discord:
    - `/event add` có `lap` (7 mẫu, gồm hằng tháng / hằng năm theo âm lịch) và nhận ngày âm `10/3 âm`.
    - `/event delete` có `ngay` + `pham-vi` để xoá một lần / từ lần đó trở đi.
    - `/task add` có `lap`, hạn nhận ngày âm.
    - Lệnh mới **`/amlich [ngay]`**: ngày âm, Can Chi, năm nhuận, đếm ngược Tết, ngày lễ 45 ngày tới.
    - Bấm ✓ Xong việc lặp thì tin ghi "🔁 Lần tới: #id · ngày".
    - `/today`, `/week`: tiêu đề ngày có ngày âm và ngày lễ, sự kiện lặp có 🔁. Bản tin sáng có dòng âm lịch, tổng kết tối có ngày lễ của ngày mai.
  - `lib/vn-datetime.ts`: `parseVnDateWithLunar`.
- **Web**
  - `components/RecurrenceEditor.tsx`: chọn lặp (mẫu có nhãn theo ngày bắt đầu, vd "Hằng tháng vào ngày 17"; Tuỳ chỉnh: mỗi N ngày / tuần / tháng / năm, chọn thứ, theo ngày hoặc thứ trong tháng, theo âm lịch; kết thúc: không / đến ngày / sau số lần) + câu mô tả.
  - Hộp thoại sự kiện: phần Lặp lại, ngày âm + ngày lễ của ngày bắt đầu. Sửa / xoá một lần của sự kiện lặp hiện bảng chọn phạm vi, tự cuộn tới (đổi quy tắc lặp thì không cho chọn "Chỉ lần này").
  - Hộp thoại việc: phần Lặp lại (cần có hạn). Dòng việc có 🔁.
  - Trang Lịch: ngày âm trong ô ngày (mùng 1 kèm tháng, mùng 1 và rằm tô màu) và trong tiêu đề tuần / ngày / danh sách; ngày lễ; **việc có hạn** (bấm vào mở trang Việc cần làm); nút bật/tắt từng lớp (lưu trong trình duyệt); sự kiện lặp có ↻ và không kéo thả.
  - Tổng quan: sự kiện lặp có ↻ trong "Sắp tới"; lộ trình đánh dấu Phase 4 xong.
  - `lib/calendarLayers.ts` (hàm thuần cho các lớp trên lịch), `lib/eventDraft.ts` thêm `toSeriesPayload`, `recurrenceChanged`; `api.events.update/remove` nhận phạm vi.
- **Test**:
  - Shared: 26 → 44 (âm lịch: Tết 2024–2030, tháng nhuận, đổi qua lại mọi ngày 2024–2030, Can Chi, ngày lễ; quy tắc lặp).
  - Server: 176 → 187 (sự kiện lặp: bung, âm lịch, this / following / all, nhắc từng lần, bỏ nhắc ngày đã xoá; việc lặp; `/amlich`; đọc ngày âm).
  - Web: 28 → 37 (eventDraft lặp, taskDraft lặp, calendarLayers).
- README (lệnh, mục "Lặp lại & âm lịch"), PLAN (Phase 4 ✅), ARCHITECTURE (thiết kế lặp lại & âm lịch, cột mới).

### Sửa

- Ô "Khác" và ô đơn vị của mốc nhắc trong hộp thoại sự kiện bị kéo giãn hết chiều ngang (`w-full` trong `inputClass` lấn `w-24`); giờ bọc trong khung độ rộng cố định.
- Danh sách "Sắp tới" dùng khoá theo lần diễn ra, không trùng khi một sự kiện lặp có nhiều lần.
- Phiên bản 0.5.0.

### Quyết định kỹ thuật

- **Không dùng RRULE**: RRULE không lặp được theo âm lịch, và chỉ cần một tập con nhỏ. JSON có cấu trúc + bộ sinh lần diễn ra tự viết (có giới hạn vòng lặp) dễ kiểm thử hơn.
- **Một dòng cho cả chuỗi, bung khi đọc**: không sinh sẵn các lần vào DB nên sửa quy tắc là xong ngay, không phải dọn dữ liệu. Ngoại lệ chỉ có `exdates`; sửa riêng một lần thì tách thành sự kiện riêng.
- **Không kéo thả sự kiện lặp trên lịch**: kéo thả không hỏi được phạm vi, nên bắt buộc mở hộp thoại.
- **Việc lặp tạo việc mới khi xong** (không bung như sự kiện): mỗi kỳ là một việc thật, có lịch sử xong riêng; quá hạn nhiều kỳ thì chỉ tạo kỳ sắp tới, không dồn đống.
- **Âm lịch tính theo múi giờ +7** (lịch Việt Nam), không lấy lịch Trung Quốc: một số năm lệch ngày (Tết 2030 là 2/2 ở Việt Nam).

### Đã kiểm chứng

- `npm run check`: typecheck 3 workspace pass. Test shared 44/44, server 187/187, web 37/37.
- `npm run build`: chunk chính 443 kB (137 kB gzip), Lịch 272 kB, hộp thoại sự kiện tách chunk riêng 11 kB.
- Migration 0005 chạy trên DB thử của Phase 3 (dữ liệu cũ còn nguyên: 7 việc, ghi chú, cài đặt) và đã được server dev tự áp lên DB thật (kiểm tra chỉ đọc: đủ 6 migration, có các cột mới).
- Định nghĩa 8 lệnh Discord dựng ra JSON hợp lệ.
- **Chạy production thật** (port 3999, DB tạm, Discord tắt), 18 mục kiểm tra API đều đạt:
  - Sự kiện hằng tuần 6 lần; sửa một lần → sự kiện riêng; xoá một lần; sửa "từ lần này" → chuỗi cũ cắt tới hôm trước + chuỗi mới.
  - Ngày không phải lần diễn ra → 404; `scope=this` thiếu ngày → 400; âm lịch hằng ngày → 400.
  - Giỗ 10/3 âm hằng năm ra đúng 16/4/2027 và 4/4/2028.
  - Việc "mỗi 2 ngày" xong → việc mới +2 ngày, giờ nhắc dời theo; việc lặp thiếu hạn → 400.
  - **Nhắc thật**: chuỗi hằng ngày bắt đầu hôm qua, lần hôm nay 20:00, nhắc trước 1 phút → tin gửi đúng 19:59:00.
- **Trình duyệt** (bản production):
  - Lịch tháng có ngày âm; tuần có ngày âm ở tiêu đề, việc ở hàng cả ngày.
  - Mở một lần của sự kiện lặp, sửa "Tất cả các lần" đổi tên cả chuỗi.
  - Tạo sự kiện "Tuỳ chỉnh T2/T4/T5, 6 lần" ra đúng 6 lần; xoá "Chỉ lần này" ngày 23/12 thì mất đúng lần đó.
  - Bấm việc trên lịch mở hộp thoại việc (lặp "Mỗi 2 ngày").
  - Giao diện điện thoại (danh sách có ngày âm, ngày lễ Giáng sinh / QĐND).
  - Lỗi tìm ra khi thử đã sửa: việc có giờ 23:30 tràn sang ngày hôm sau trên lịch; ô nhập bị kéo giãn; bảng chọn phạm vi nằm khuất.
- **Discord thật** (bot đang chạy với DB thật, đã `discord:register` 8 lệnh, dữ liệu thử có tiền tố "[Thử]" và đã xoá hết sau khi thử):
  - `/amlich`: "Mùng 9 tháng Mười Một năm Bính Ngọ", ngày Ất Sửu, còn 51 ngày tới Tết Đinh Mùi (06/02/2027), 5 ngày lễ 45 ngày tới.
  - `/event add` ngày `12/11 âm` + lặp "Hằng tháng (âm lịch)" → 20/12/2026, dòng 🔁 và 🌙. `/week`: tiêu đề ngày có "9/11 âm", lần lặp có 🔁, 22/12 có 🎉 Thành lập QĐND.
  - `/event delete` có `ngay:20/12` → chỉ thêm 2026-12-20 vào `exdates`. Không có `ngay` → xoá cả chuỗi lặp.
  - `/task add` lặp hằng ngày, hạn 20:19, nhắc trước 1 phút → tin nhắc về DM đúng 20:18. Bấm ✓ Xong → "🔁 Lần tới: #2 · Ngày mai 20:19". DB: việc mới mang quy tắc lặp, nhắc dời sang 18/12 20:18, việc cũ bỏ quy tắc lặp. `/task delete` xoá được cả hai.

### Chưa làm / Lưu ý

- Lệnh đang đăng ký theo server (`DISCORD_GUILD_ID`), nên chỉ gõ được trong server đó (bot trả lời ẩn), không gõ được trong DM với bot. Tin nhắc và nút bấm vẫn gửi vào DM bình thường. Muốn gõ lệnh trong DM thì đăng ký global (để trống `DISCORD_GUILD_ID` rồi chạy lại `discord:register`). **Đã chuyển sang global ở 0.5.1.**
- Chưa thử trên Discord thật: `/digest`, lệnh `/note`, nút Hoãn (`/today` đã thử ở 0.5.1). Các phần này không đổi nhiều ở phase này và đã có test.
- Sửa "Lần này và các lần sau" với quy tắc có `count` thì chuỗi mới đếm lại từ đầu.
- Chưa có: kéo thả từng lần của sự kiện lặp, nhập ngày âm trên web, ngày lễ tự định nghĩa, tag cho việc.
- Chưa khởi tạo git.

---

## [0.4.0] - 2026-12-17: Phase 3: Việc cần làm & bản tin

### Thêm

- **Shared**
  - `schemas/tasks.ts`: `taskInputSchema` dùng chung cho tạo và PATCH (không `.default()`), `TaskDto`, `TasksSummary`, `listTasksQuerySchema`. Hàm thuần `taskBucket` (Quá hạn / Hôm nay / Sắp tới / Chưa có hạn / Đã xong), `compareOpenTasks`, `formatDueLabel` ("Hôm nay 14:00", "Ngày mai", "Thứ Bảy, 19/12"), `taskFieldsFromNote`.
  - `schemas/settings.ts`: cài đặt theo nhóm `morningDigest`, `eveningDigest`, `weather` (mặc định: sáng 07:00 bật, tối 21:00 bật, thời tiết tắt / Hà Nội), `settingsPatchSchema` (khoá lạ bị từ chối), `WEATHER_LOCATIONS` (13 thành phố), `DIGEST_KINDS`.
- **Server**
  - DB: bảng `tasks`, `settings`, `digest_deliveries` (migration `drizzle/0004_tasks_settings_digest.sql`, chỉ thêm bảng mới).
  - `modules/tasks`: service CRUD, `complete`, `createFromNote` (tạo việc + xoá ghi chú trong một transaction), `dispatchReminders`, `snoozeReminder`. API `GET /api/tasks` (`status=open|done`, `limit`, `offset`), `GET /api/tasks/summary`, `GET|PATCH|DELETE /api/tasks/:id`, `POST /api/tasks`, `POST /api/tasks/from-note/:noteId`.
  - `modules/settings`: `GET|PATCH /api/settings`.
  - `modules/digest`: nội dung bản tin sáng / tổng kết tối (`digest-message.ts`), thời tiết Open-Meteo (`weather.ts`), service `build`, `preview`, `sendNow`, `dispatchDue`. API `GET /api/digest/preview?kind=`, `POST /api/digest/send`.
  - Job mới: `task-reminders` và `daily-digest` (đều chạy mỗi phút).
  - Discord:
    - Lệnh `/task add | list | done | delete`, `/digest`. `/today` có thêm mục **Việc cần làm** (quá hạn + hạn hôm nay).
    - Tin nhắc việc có nút **✓ Xong / Hoãn 1 giờ / Nhắc lại ngày mai**; bản tin có nút "✓ #id tên việc". Bấm xong thì chỉ nút của việc đó biến mất, tin được ghi thêm trạng thái.
    - Tin lưu nhanh qua DM có thêm nút **✅ Thành việc cần làm** (cạnh Hoàn tác).
  - `modules/events/event-message.ts`: tách phần định dạng sự kiện ra khỏi `discord/` để bản tin dùng lại (`discord/event-format.ts` chỉ re-export).
- **Web**
  - Trang **Việc cần làm** (`/tasks`): ô thêm nhanh (Enter, chọn hạn Hôm nay / Ngày mai), các nhóm Quá hạn / Hôm nay / Sắp tới / Chưa có hạn, mục Đã xong thu gọn có "Tải thêm", ô tròn đánh dấu xong / mở lại, `?id=` mở thẳng một việc.
  - Hộp thoại việc (`TaskDialog`): tên, ưu tiên, hạn (ngày + giờ tuỳ chọn, chip Hôm nay / Ngày mai / Tuần sau), giờ nhắc (chip Đúng hạn / Trước 15 phút / 1 giờ / 1 ngày, hạn không giờ thì 8:00 ngày hạn / 20:00 hôm trước; báo trước nếu giờ nhắc đã qua), ghi chú, xoá, đánh dấu xong.
  - Trang **Cài đặt** (thay trang chờ, tải lười): bật/tắt và giờ gửi từng bản tin, thời tiết (chọn thành phố hoặc nhập toạ độ), **Xem trước** bản tin (hiển thị cả nút), **Gửi thử qua Discord**.
  - Ghi chú trong Hộp thư có nút **→ Việc cần làm** (hộp thoại điền sẵn, sửa được trước khi lưu, ghi chú bị xoá) và **→ Sự kiện** (tạo sự kiện ở giờ chẵn kế tiếp, ghi chú được gắn vào sự kiện và ra khỏi Hộp thư). `EventDialog` có thêm `heading`, `onSaved`.
  - Tổng quan: khối **Việc cần làm** (số quá hạn / hôm nay / chưa xong, danh sách đánh dấu xong được); lộ trình đánh dấu Phase 3 xong. Thanh bên hiện số việc quá hạn + hôm nay (đỏ nếu có việc quá hạn).
  - `lib/taskDraft.ts`, `hooks/useTasks.ts`, `hooks/useSettings.ts`, `hooks/useNowWall.ts` (giờ hiện tại tự cập nhật để "quá hạn" đổi đúng lúc).
- **Test**:
  - Shared: 15 → 26.
  - Server: 140 → 176 (tasks service với đồng hồ giả, task-message, settings, weather, digest service, API tasks).
  - Web: 24 → 28 (taskDraft).
- README: lệnh `/task`, `/digest`, mục "Việc cần làm & bản tin". PLAN, ARCHITECTURE cập nhật.

### Sửa

- `discord/buttons.ts`: thêm `keepButtons` (giữ lại các nút còn dùng khi cập nhật tin). `appendStatus` chuyển sang `discord/format.ts` để nút nhắc lịch và nút việc dùng chung.
- `discord/components/note-buttons.ts` xử lý thêm `note:task:<id>`.
- Phiên bản 0.4.0.

### Quyết định kỹ thuật

- **Hạn và giờ nhắc tách riêng**: hạn là ngày (có thể kèm giờ), nhắc là một mốc tuyệt đối. Nhắc một lần là đủ cho việc cần làm; không dùng mảng mốc như sự kiện để form đơn giản.
- **Nhắc việc không cần bảng nhật ký**: chỉ có một mốc mỗi việc nên dùng cột `remind_sent_at` + UPDATE có điều kiện để nhận việc trước khi gửi. Giờ nhắc đã qua lúc đặt thì đánh dấu luôn là đã nhắc, giống quy tắc "không hồi tố" của nhắc lịch. Mở lại việc sau giờ nhắc cũng không nhắc lại.
- **Bản tin chạy mỗi phút, không đặt cron theo giờ gửi**: giờ đổi được trên web mà không phải khởi động lại scheduler. Điều kiện "giờ hẹn ≥ lúc đổi cài đặt" chặn việc vừa bật lúc 9:00 đã nhận ngay bản tin 7:00.
- **Thời tiết lỗi không làm hỏng bản tin**: timeout 5 giây, cache 30 phút, lỗi thì bỏ dòng thời tiết. Test không gọi mạng (thời tiết giả mặc định trong `createTestContext`).
- **Chuyển ghi chú → việc xoá ghi chú** (một transaction, nội dung chuyển sang mục ghi chú của việc) để Hộp thư không còn mục đã xử lý. Ghi chú → sự kiện thì **giữ** ghi chú và gắn vào sự kiện, vì ghi chú có thể dài hơn mô tả sự kiện.
- Badge thanh bên và nhóm việc tính ở trình duyệt từ cùng một truy vấn danh sách việc chưa xong (React Query gộp request), nên luôn khớp với trang Việc cần làm. `GET /api/tasks/summary` vẫn có cho Discord / sau này.
- Trang Cài đặt tải lười vì dùng chung trình hiển thị markdown với trang Ghi chú.

### Đã kiểm chứng

- `npm run check`: typecheck 3 workspace pass. Test shared 26/26, server 176/176, web 28/28.
- `npm run build`: chunk chính 427 kB (131 kB gzip; zod giờ nằm trong chunk chính thay vì chunk riêng 87 kB), Cài đặt 8 kB, Ghi chú 16 kB + markdown 163 kB dùng chung, Lịch 271 kB.
- Migration 0004 được thử trên DB trong RAM, rồi trên DB thử của Phase 2 (đã có dữ liệu). Server dev của chủ dự án đã tự áp 0004 lên DB thật, khởi động lại với 4 job, bot vẫn kết nối.
- Định nghĩa `/task` (4 lệnh con) và `/digest` dựng ra JSON hợp lệ.
- **Chạy production thật** (port 3999, DB tạm, Discord tắt nên thông báo ra console), 28 mục kiểm tra API, không lỗi:
  - Cài đặt mặc định, bật thời tiết, giờ sai / khoá lạ bị từ chối.
  - Tạo việc, việc đặt giờ nhắc đã qua thì `reminded=true`, tên trống / ngày 30/2 bị từ chối, summary, thứ tự sắp xếp.
  - Ghi chú → việc (ghi chú mất, chuyển lại báo 404), xong / mở lại, PATCH xoá hạn, xoá.
  - Xem trước bản tin sáng / tối với **thời tiết thật** từ Open-Meteo, gửi thử.
  - **Job tự chạy**: việc hẹn nhắc sau 1 phút được gửi đúng 19:23:00 kèm 3 nút; đặt tổng kết tối lúc 19:24 thì bản tin tự gửi đúng 19:24:00 và được ghi `sent` trong `digest_deliveries`.
- **Trình duyệt** (bản production): Tổng quan (khối Việc cần làm, badge), trang Việc cần làm (thêm nhanh có hạn, mở hộp thoại, chip "Trước 1 giờ" rồi lưu), Cài đặt (xem trước có nút), ghi chú Hộp thư → việc (chuyển sang /tasks) và → sự kiện (ghi chú gắn sự kiện, Hộp thư về 0), giao diện điện thoại. Console không có lỗi ngoài 404 do chính bài thử gọi.

### Chưa làm / Lưu ý

- **Cần chạy `npm run discord:register`** để `/task`, `/digest` hiện trên Discord (giờ có 7 lệnh).
- **Bản tin bật sẵn**: server dev đang chạy sẽ gửi tổng kết tối lúc 21:00 hôm nay và bản tin sáng lúc 7:00 mai qua DM. Muốn tắt hay đổi giờ thì vào trang Cài đặt.
- Chưa thử trên Discord thật: các lệnh `/task`, `/digest`, nút ✓ Xong / Hoãn trên tin nhắc việc và bản tin, nút "Thành việc cần làm" trên tin lưu nhanh. Nội dung tin và logic nút đã có test tự động, luồng gửi đã chạy thật qua kênh console.
- Chưa có: việc lặp lại, hiện việc trên trang Lịch, tag cho việc, hoãn từ web.
- Thời tiết chỉ lấy dự báo theo ngày (một dòng), chưa có cảnh báo mưa theo giờ.
- Chưa khởi tạo git.

---

## [0.3.0] - 2026-12-17: Phase 2: Ghi chú & lưu nhanh

### Thêm

- **Shared**
  - `text.ts`: `foldVi` (chữ thường, bỏ dấu, đ → d, giữ nguyên độ dài chuỗi), `searchTerms`, `markdownToPlain` (cả bảng), `makeExcerpt` (đoạn trích quanh từ khớp), `extractHashtags`. Shared có Vitest từ bản này.
  - `schemas/notes.ts`: `noteInputSchema` dùng chung cho tạo và PATCH (mọi trường tuỳ chọn, cố ý không dùng `.default()`), chuẩn hoá tag (`#Việc-Nhà` → `việc-nhà`), `listNotesQuerySchema`, `NoteDto`, `NoteListItem`, `NotesSummary`, `noteDisplayTitle`. `EventRef` trong `schemas/events.ts`.
- **Server**
  - DB: bảng `notes`, `tags`, `note_tags` (migration `drizzle/0002_notes.sql`) và bảng ảo FTS5 `notes_fts` (migration tự viết `drizzle/0003_notes_fts.sql`).
  - `modules/notes`: service CRUD. Tag dùng chung, tag không còn ghi chú nào thì tự xoá. Chỉ mục tìm kiếm được cập nhật trong cùng transaction, tự dựng lại khi lệch. Có `quickCapture` để lưu nhanh.
  - API: `GET /api/notes` (`q`, `tag`, `filter=all|inbox|pinned`, `eventId`, `limit`, `offset`), `GET /api/notes/summary`, `GET|PATCH|DELETE /api/notes/:id`, `POST /api/notes`.
  - `eventsService.refs(ids)`: thông tin ngắn của sự kiện được gắn vào ghi chú.
  - Discord:
    - **Nhắn DM cho bot là lưu vào Hộp thư.** `#tag` trong tin nhắn thành tag. Bot trả lời kèm nút **Hoàn tác**.
    - Lệnh `/note add | list | search | show | delete`.
    - Người lạ nhắn tin thì bị từ chối. Tệp đính kèm chưa hỗ trợ, bot báo lại.
  - Lỗi validate trên Discord giờ ghi rõ từng trường sai (`describeAppError`), áp dụng cho cả `/event`.
- **Web**
  - Trang **Ghi chú** (tải lười, chunk riêng):
    - Danh sách: tìm kiếm (gõ không dấu được), lọc Tất cả / Hộp thư / Đã ghim kèm số lượng, lọc theo tag, nút "Tải thêm".
    - Trình soạn markdown có tab Soạn / Xem trước (GFM: bảng, checklist, gạch ngang).
    - Ô tag dạng chip (dán nhiều tag một lần được), ghim, nút "Đã xử lý" (chuyển khỏi Hộp thư), chip sự kiện gắn kèm (bỏ gắn được), xoá.
    - Trên điện thoại: chuyển qua lại giữa danh sách và trình soạn.
  - **Tự lưu** sau 0,8 giây ngừng gõ, Ctrl+S lưu ngay. Trạng thái hiện: Đã lưu ✓ / Chưa lưu / Đang lưu / Lỗi kèm "Thử lại".
  - Hộp thoại sự kiện có mục **Ghi chú liên quan** và nút "+ Ghi chú cho sự kiện".
  - Trang Tổng quan:
    - Thêm khối **Ghi chú** (số lượng, mới lưu nhanh, đã ghim).
    - Lộ trình đánh dấu Phase 2 xong.
    - Thanh bên hiện số ghi chú trong Hộp thư.
- **Test**:
  - Shared: 15 test.
  - Server: 116 → 140 (notes service, API notes, định dạng tin Discord).
  - Web: 16 → 24 (noteDraft, format).

### Sửa

- `buildButtonRows` chuyển sang `discord/buttons.ts`, dùng chung cho notifier và lưu nhanh.
- Sửa/xoá sự kiện trên web làm mới cả dữ liệu ghi chú (tên/giờ sự kiện gắn kèm).
- Phiên bản 0.3.0.

### Quyết định kỹ thuật

- **Tìm kiếm tiếng Việt**:
  - Bộ tách từ FTS5 `unicode61 remove_diacritics 2` không gập "đ". Vì vậy service ghi vào chỉ mục nội dung đã qua `foldVi`, và câu tìm cũng được gập dấu. Gõ "di cho" sẽ ra "Đi chợ".
  - Phải khớp mọi từ (AND). Các từ trước khớp nguyên từ, **chỉ từ cuối khớp tiền tố** (người dùng có thể đang gõ dở).
  - Xếp hạng BM25 theo trọng số: tiêu đề 10, tag 5, nội dung 1.
  - Bản đầu cho mọi từ khớp tiền tố. Khi chạy thử thật, "di cho" khớp cả "định … chốt" nên đã đổi.
- Chỉ mục FTS do service cập nhật, không dùng trigger, vì nội dung phải gập dấu bằng JS. Lúc khởi động, nếu số dòng lệch với bảng `notes` thì tự dựng lại.
- Tag:
  - Lưu chữ thường, NFC. Cho phép chữ có dấu, số, `-`, `_`, `/`.
  - Tối đa 10 tag mỗi ghi chú, 32 ký tự mỗi tag.
- `updatedAt` chỉ đổi khi nội dung đổi (tiêu đề, nội dung, tag, sự kiện gắn). Ghim hay chuyển khỏi Hộp thư không làm ghi chú nhảy lên đầu.
- **Web tự lưu thay vì có nút Lưu**:
  - Router dạng khai báo không có `useBlocker`, nên với nút Lưu thì bấm sang trang khác là mất dữ liệu.
  - Các lần lưu xếp hàng tuần tự, PATCH chỉ gửi trường đã đổi. Rời trình soạn thì lưu nốt phần chưa lưu.
  - Ghi chú mới chỉ được tạo khi đã có chữ.
- Xoá sự kiện thì ghi chú vẫn còn, chỉ mất liên kết (`ON DELETE SET NULL`).
- Chỉ tin DM Discord và `/note add` mới tự lấy `#tag` trong nội dung. Trên web đã có ô tag nên không tự lấy.

### Đã kiểm chứng

- `npm run check`: typecheck 3 workspace pass. Test shared 15/15, server 140/140, web 24/24.
- `npm run build`: chunk chính 320 kB (101 kB gzip), chunk Ghi chú 178 kB (54 kB gzip). Chunk Lịch còn 280 kB vì zod tách thành chunk dùng chung 87 kB.
- Migration được thử trên DB trong RAM trước khi server dev chạm vào DB thật. DB thật đã áp 0002 + 0003 (4 migration, bảng `notes` rỗng).
- **Chạy production thật** (port 3999, DB tạm), 19 mục kiểm tra API:
  - Tạo/sửa/xoá, chuẩn hoá tag, gắn sự kiện.
  - Tìm không dấu, lọc, summary.
  - PATCH chỉ đổi cờ thì giữ nguyên `updatedAt`. Ghi chú trống bị từ chối.
  - Khởi động lại: chỉ mục còn nguyên, không dựng lại.
  - Xoá chỉ mục bằng tay rồi khởi động: tự dựng lại, tìm được.
- **Trình duyệt** (bản production):
  - Hiển thị markdown (bảng, danh sách).
  - Tạo ghi chú mới và gõ tiếp ngay trong lúc đang tạo: không mất chữ, URL tự đổi `?id=new` → `?id=5`.
  - Dán 2 tag một lần; tag sai được báo lỗi.
  - Bấm sang ghi chú khác ngay sau khi gõ: phần vừa gõ vẫn được lưu.
  - Tìm "qua sinh nh"; badge Hộp thư và nút "Đã xử lý".
  - Ghi chú liên quan trong hộp thoại sự kiện, tạo ghi chú cho sự kiện.
  - Xoá ghi chú; giao diện điện thoại.
- Định nghĩa lệnh `/note` dựng ra JSON hợp lệ (5 lệnh con). Server dev đã khởi động lại với code mới, bot Discord kết nối bình thường.

### Chưa làm / Lưu ý

- **Cần chạy `npm run discord:register`** để lệnh `/note` hiện trên Discord. Lưu nhanh qua DM không cần đăng ký.
- Chưa thử trên Discord thật: DM vào Hộp thư, nút Hoàn tác, các lệnh `/note`. Định dạng tin trả lời đã có test tự động.
- Tệp đính kèm trong DM chưa được lưu.
- Chưa có ghi chú theo ngày/nhật ký (Phase 7). Chưa chuyển được ghi chú Hộp thư thành sự kiện hay việc (Phase 3).
- Sau `npm run build` phải khởi động lại server production. Server đọc `index.html` lúc khởi động, nên tab đang mở có thể trắng trang tới khi tải lại.
- Chưa khởi tạo git.

---

## [0.2.0] - 2026-12-17: Phase 1: Lịch & nhắc lịch

### Thêm

- **Shared** `schemas/events.ts`: `eventPayloadSchema` (discriminated union theo `allDay`), `EventDto`, query schema, hằng số (màu, mốc nhắc mặc định/gợi ý, giới hạn), `formatReminderLabel`.
- **Server**
  - DB: bảng `events` (mốc nhắc ở cột JSON `reminder_offsets`) và `reminder_deliveries` (nhật ký gửi, khoá UNIQUE chống trùng). Migration `drizzle/0001_events_reminders.sql`.
  - `lib/time.ts` (Luxon, giờ wall ↔ UTC theo `APP_TIMEZONE`), `lib/vn-datetime.ts` (đọc ngày/giờ tiếng Việt: "mai", "thứ 6", "25/12", "9h30", "3h chiều"…), `lib/text.ts`.
  - `modules/events`: service CRUD + API `GET /api/events?from&to`, `GET /api/events/upcoming?days`, `GET|PUT|DELETE /api/events/:id`, `POST /api/events`.
  - `modules/reminders`: lõi tính mốc nhắc (hàm thuần), nội dung tin nhắc tiếng Việt, service `dispatchDue` / `snooze` / `acknowledge`; job `reminder-dispatcher` chạy mỗi phút.
  - Notifier thêm `isReady()` và `actions` (nút bấm).
  - Discord: `/today`, `/week`, `/event add`, `/event delete`; nút **Hoãn 10 phút / Hoãn 1 giờ / Đã biết** trên tin nhắc (`discord/components/`). Nút bấm cũng chỉ chủ sở hữu dùng được. Trả lời ẩn trong server, trả lời thường trong DM.
- **Web**
  - Trang **Lịch** (FullCalendar 6): tháng / tuần / ngày / danh sách, tiếng Việt, tuần bắt đầu Thứ 2, vạch giờ hiện tại. Chọn khoảng trống để tạo, bấm sự kiện để sửa, kéo thả / kéo giãn lưu ngay (lỗi thì trả về chỗ cũ). Theme tối; trên điện thoại mặc định dạng danh sách. Trang được tải lười (chunk riêng).
  - Hộp thoại sự kiện: cả ngày, ngày giờ (đổi giờ bắt đầu thì giữ thời lượng), chip mốc nhắc + mốc tuỳ chỉnh (phút/giờ/ngày, tối đa 5), màu, địa điểm, ghi chú, xoá.
  - Tổng quan: thẻ **Sắp tới · 7 ngày**; lộ trình đánh dấu Phase 1 xong.
  - `components/ui.tsx`: `Modal`, `Field`, `ErrorBanner`, `inputClass`, thêm kiểu nút `secondary`/`danger`. `lib/wallTime.ts`, `lib/eventDraft.ts`, `lib/eventColors.ts`, `hooks/useEvents.ts`, `useAppTimezone()`.
- **Test**: server 23 → 116 test (time, vn-datetime, events service, reminder engine/message/service với đồng hồ giả, API events); web có Vitest với 16 test (wallTime, eventDraft).
- README: mục "Dùng trên Discord".

### Sửa

- **`npm run build` đóng gói React bản development** (lỗi có từ Phase 0): `loadEnv()` của Vite đọc `.env` gốc có `NODE_ENV=development` và tự đặt `VITE_USER_NODE_ENV` (bất kể prefix). `apps/web/vite.config.ts` giờ chỉ đọc `PORT` bằng `util.parseEnv` của Node. Chunk chính giảm 627 kB → 314 kB (99 kB gzip).
- `packages/shared` khai báo `"sideEffects": false`: zod không còn bị kéo vào chunk chính của web.
- `lib/time.ts` đọc ngày giờ chặt hơn: từ chối `24:00` và ngày không tồn tại (kiểm tra khứ hồi chuỗi).
- `truncateMessage` chuyển sang `lib/text.ts` (module nhắc lịch không phụ thuộc thư mục `discord/`).
- Phiên bản 0.2.0.

### Quyết định kỹ thuật

- **API dùng giờ wall** theo `APP_TIMEZONE` (`'YYYY-MM-DDTHH:mm'`, cả ngày `'YYYY-MM-DD'` với end là ngày cuối có tính). Server làm mọi phép đổi múi giờ.
- **Web chạy FullCalendar với `timeZone: 'UTC'`** + nạp chuỗi wall + option `now` theo `APP_TIMEZONE`: lịch luôn đúng giờ VN dù máy đặt múi giờ nào.
- **FullCalendar 6.1 thay vì 7**: bản 7 viết lại thành headless và dùng Temporal, API chưa ổn định với React; bản 6 ổn định, có sẵn locale `vi`.
- **Mốc nhắc là cột JSON**, không có bảng quy tắc riêng; xoá sự kiện là xoá hẳn (nhật ký gửi xoá theo cascade).
- **Chống trùng bằng khoá UNIQUE `(event_id, offset_minutes, occurrence_start)`, chèn trước gửi sau.** Gửi bù tối đa 6 giờ; mốc đã qua lúc lưu sự kiện thì không nhắc; lỗi thì thử lại tối đa 3 lần; bước gửi lại chạy trước bước tạo mới để mốc vừa lỗi không bị thử lại ngay trong cùng lượt.
- Sự kiện cả ngày nhắc theo mốc 08:00. Mặc định: có giờ nhắc trước 15 phút, cả ngày nhắc 8:00 cùng ngày.

### Đã kiểm chứng

- `npm run check`: typecheck 3 workspace pass; test 116/116 (server) + 16/16 (web).
- `npm run build`: chunk chính 314 kB (99 kB gzip), chunk Lịch 366 kB (107 kB gzip), không còn cảnh báo kích thước.
- **Chạy production thật** (port 3999, DB tạm, notifier console):
  - Tạo sự kiện A rồi **tắt server trước giờ nhắc**, bật lại sau giờ nhắc: A được gửi **đúng 1 lần** kèm ghi chú "Gửi bù: trễ 2 phút".
  - Sự kiện B nhắc **đúng giờ** (08:14:00Z).
  - Chờ thêm một nhịp cron: không gửi trùng.
  - `/api/system/status` hiển thị job `reminder-dispatcher` chạy mỗi phút, không lỗi.
- **Trình duyệt** (bản production): đăng nhập; thẻ "Sắp tới" đúng; lịch tháng/tuần đúng giờ VN; tạo sự kiện qua hộp thoại (API xác nhận 16:00–17:00, nhắc [15, 30], màu sky); **kéo thả** sang 18/12 18:00 (API xác nhận); mở sửa nạp đúng dữ liệu; giao diện điện thoại (danh sách tuần); console không có lỗi mới.
- `npm run dev` của chủ dự án vẫn chạy bình thường sau các thay đổi (migration 0001 đã áp dụng, job đã đăng ký).
- **Bot Discord thật** (chủ dự án cài theo README): bot kết nối; `/event add` tạo sự kiện (`source: discord`); tin nhắc DM gửi đúng phút (16:49:00, lần thử đầu, không lỗi); nút **Đã biết** cập nhật trạng thái `done`. Mốc nhắc đã qua lúc tạo thì không gửi, đúng thiết kế.

### Chưa làm / Lưu ý

- Nút **Hoãn** chưa bấm thử trên Discord thật (đã có test tự động cho logic hoãn). Mỗi khi thêm/đổi lệnh phải chạy lại `npm run discord:register`.
- Discord chưa có `/event edit`: sửa sự kiện trên web.
- Sự kiện lặp và âm lịch thuộc Phase 4.
- Thêm mốc nhắc mới cho sự kiện mà mốc đó đã qua thì không gửi (theo luật "không nhắc hồi tố"); lệnh `/event add` có cảnh báo trường hợp này.
- Ô chọn ngày/giờ của trình duyệt hiển thị theo ngôn ngữ của máy (ví dụ `12/17/2026, 04:00 PM` nếu Windows dùng en-US); giá trị lưu vẫn đúng.
- Chưa khởi tạo git.

---

## [0.1.0] - 2026-12-17: Phase 0: Nền móng

### Thêm

- **Monorepo npm workspaces**: `packages/shared`, `apps/server`, `apps/web`; cấu hình chung `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`), Prettier, EditorConfig, `.gitignore`, `.env.example` (đã copy sẵn thành `.env`).
- **Tài liệu**: `CLAUDE.md` (luật project + quy ước), `docs/PLAN.md` (mục tiêu, ý tưởng bổ sung, lộ trình Phase 0–7, các câu hỏi cần chốt), `docs/ARCHITECTURE.md` (kiến trúc, mẫu module, quy ước thời gian/API/lỗi, thiết kế bộ máy nhắc lịch), `README.md` (cài đặt, thiết lập Discord).
- **`packages/shared`**: mã lỗi API (`ErrorCode`), `ApiErrorBody`, schema `loginInputSchema`, kiểu `MeResponse`, `HealthResponse`, `SystemStatusResponse`, `DiscordStatus`, `JobStatus`.
- **Server (`apps/server`)**
  - `config/env.ts`: đọc `.env` gốc bằng `process.loadEnvFile`, validate bằng zod, coi giá trị rỗng như chưa đặt, báo lỗi dễ đọc. Bắt buộc `DISCORD_OWNER_ID` khi bật bot.
  - `db/`: SQLite (better-sqlite3, WAL, foreign keys) + Drizzle; migration tự chạy khi khởi động. Migration đầu tiên `drizzle/0000_init.sql` tạo bảng `sessions`.
  - `modules/auth`: đăng nhập bằng mật khẩu (scrypt), session lưu DB (chỉ lưu SHA-256 của token), cookie `mc_session` httpOnly + SameSite=Lax, khoá tạm sau 10 lần sai trong 15 phút. API: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
  - `modules/system`: `GET /api/system/health` (công khai), `GET /api/system/status` (trạng thái bot, scheduler, múi giờ, phiên bản).
  - `http/`: Hono app, middleware xác thực **bảo mật mặc định** cho mọi `/api/*` (danh sách công khai `PUBLIC_API_PATHS`), định dạng lỗi JSON thống nhất, helper `parseBody`/`parseQuery`, log request, phục vụ web đã build + SPA fallback ở production.
  - `discord/`: bot discord.js chỉ phản hồi chủ sở hữu, xử lý lỗi lệnh, lệnh `/ping`, notifier gửi DM. Script `npm run discord:register`.
  - `scheduler/`: bọc croner theo múi giờ `APP_TIMEZONE`, chống chạy chồng, lưu lần chạy/lỗi gần nhất; job `cleanup-sessions` (04:00 hằng ngày).
  - `notifier/`: interface `Notifier` (Discord DM hoặc console khi bot tắt).
  - `scripts/hash-password.ts`: tạo `WEB_PASSWORD_HASH`.
  - Tắt êm (SIGINT/SIGTERM): dừng scheduler → bot → HTTP → đóng DB.
- **Web (`apps/web`)**: React 19 + Vite 8 + Tailwind 4 + TanStack Query + React Router 8. Gồm trang đăng nhập, layout có thanh điều hướng (Tổng quan / Lịch / Ghi chú / Cài đặt), bảo vệ route, tự về `/login` khi phiên hết hạn. Trang Tổng quan hiển thị trạng thái bot, hệ thống, tác vụ định kỳ và lộ trình. Các trang Lịch / Ghi chú / Cài đặt mới là khung chờ.
- **Test (Vitest)**: 23 test gồm password, env, auth service (DB thật trong RAM + migration), scheduler, và luồng HTTP đăng nhập → gọi API → đăng xuất.

### Quyết định kỹ thuật

- **Một tiến trình** cho API + bot + scheduler: chỉ một thứ cần chạy 24/7, dùng chung DB. Bot tắt được độc lập.
- **SQLite + Drizzle**: một file, không cần server DB, migration có version.
- **ID số nguyên** cho dữ liệu (dễ gõ trong lệnh Discord).
- **Không dùng `@hono/zod-validator`**: kiểu generic phức tạp với Hono 5, thay bằng helper `parseBody`/`parseQuery` tự viết (đơn giản, type-safe).
- **Server dev dùng `node --watch --import tsx`** thay vì `tsx watch`: `tsx watch` bị treo khi chạy dưới `concurrently` trên Windows (đã tái hiện và kiểm chứng).
- Dùng bản mới nhất của mọi thư viện (TS 7, Hono 5, React Router 8, Vite 8…). API của từng thư viện đã được đối chiếu với type definitions thật trước khi viết code.

### Đã kiểm chứng

- `npm run check`: typecheck 3 workspace pass, 23/23 test pass.
- `npm run build`: web build OK (JS ~118 kB gzip).
- Chạy production thật: health 200, API chưa đăng nhập trả 401, SPA phục vụ mọi route, đăng nhập → cookie → status 200. Đã thử giao diện trong trình duyệt: đăng nhập, xem Tổng quan, đăng xuất, mở trang bảo vệ sau khi đăng xuất thì bị chuyển về `/login`.
- `npm run dev`: server 3000 + Vite 5173, proxy `/api` hoạt động, Tailwind biên dịch, server tự reload khi sửa file.

### Chưa làm / Lưu ý

- Chưa thử bot Discord với token thật (cần chủ dự án tạo app Discord, xem README).
- Chưa khởi tạo git.
- Nút đăng xuất trên màn hình hẹp đang nằm dưới thanh điều hướng; giao diện mobile sẽ chỉnh kỹ hơn ở các phase sau.
