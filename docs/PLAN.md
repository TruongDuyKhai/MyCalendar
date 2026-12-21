# MyCelendar — Kế hoạch tổng thể

> Tài liệu sống: cập nhật mỗi khi đổi phạm vi hoặc hoàn thành một phase.
> Kiến trúc kỹ thuật chi tiết: [ARCHITECTURE.md](ARCHITECTURE.md). Lịch sử thay đổi: [CHANGELOG.md](CHANGELOG.md).

## 1. Mục tiêu

Một hệ thống **lịch + ghi chú cá nhân, chỉ phục vụ một người dùng (chủ sở hữu)**, gồm:

- **Discord bot**: kênh tương tác nhanh, gồm nhận nhắc lịch, thêm lịch/ghi chú bằng lệnh, và nhắn tin để lưu nhanh.
- **Website**: giao diện đầy đủ để xem lịch tháng/tuần, quản lý ghi chú, task và cài đặt.
- **Server**: một tiến trình Node.js duy nhất chạy API, bot và bộ lập lịch (scheduler). Dữ liệu lưu trong SQLite.

Nguyên tắc sản phẩm:

1. **Không bỏ lỡ nhắc lịch.** Nếu server tắt rồi bật lại, nhắc lịch bị lỡ vẫn được gửi bù (trong giới hạn thời gian) và không gửi trùng.
2. **Nhập nhanh hơn mở app.** Mọi thứ có thể ghi lại từ Discord trong vài giây.
3. **Một người dùng, bảo mật mặc định.** Bot chỉ phản hồi chủ sở hữu, và mọi API đều yêu cầu đăng nhập trừ khi được mở rõ ràng.
4. **Dễ nâng cấp.** Logic nghiệp vụ nằm trong service dùng chung, còn web và Discord chỉ là hai "lớp vỏ" gọi vào service đó.

## 2. Phạm vi tính năng

| Nhóm           | Tính năng                                                                       | Phase |
| -------------- | ------------------------------------------------------------------------------- | ----- |
| Nền móng       | Monorepo, cấu hình, DB + migration, đăng nhập web, bot khung, scheduler khung   | 0 ✅  |
| Lịch           | CRUD sự kiện, xem lịch tháng/tuần/ngày/danh sách, màu/nhóm                      | 1 ✅  |
| Nhắc lịch      | Nhắc trước N phút qua Discord DM, gửi bù khi lỡ, chống trùng, nút Hoãn/Xong     | 1 ✅  |
| Ghi chú        | Markdown, tag, ghim, tìm kiếm toàn văn, gắn với ngày/sự kiện                    | 2 ✅  |
| Lưu nhanh      | Nhắn DM cho bot → vào "Hộp thư" ghi chú; `/note`                                | 2 ✅  |
| Task           | Việc cần làm, hạn chót, ưu tiên, nhắc                                           | 3 ✅  |
| Bản tin        | Bản tin sáng (lịch hôm nay, task đến hạn), tổng kết tối                         | 3 ✅  |
| Lặp lại        | Sự kiện lặp (ngày/tuần/tháng/năm, RRULE)                                        | 4 ✅  |
| **Âm lịch** 🇻🇳 | Hiển thị ngày âm, sự kiện lặp theo âm lịch (giỗ, sinh nhật âm), nhắc mùng 1/rằm | 4 ✅  |
| Nhập tự nhiên  | "mai 9h họp nhóm", "thứ 6 tuần sau 14h30 đi khám"                               | 5 ✅  |
| Triển khai     | Chạy 24/7, HTTPS truy cập từ điện thoại, backup tự động                         | 6 ✅  |
| Đồng bộ        | Xuất ICS feed để lịch điện thoại đăng ký, nhập ICS từ Google Calendar           | 6 ✅  |
| Mở rộng        | Theo dõi thói quen, tổng kết tuần, đếm ngược, AI tóm tắt (nhật ký: để sau)      | 7 ✅  |

## 3. Ý tưởng bổ sung (đề xuất thêm)

Xếp theo mức độ đáng làm, từ cao xuống thấp:

1. **Âm lịch Việt Nam.** Hiển thị ngày âm trên lịch, tạo sự kiện lặp theo ngày âm (giỗ, sinh nhật âm, Tết), và tự nhắc mùng 1/rằm. Thuật toán chuyển đổi (Hồ Ngọc Đức) chạy offline, không cần API.
2. **Nút tương tác trên tin nhắc.** Hoãn 10 phút / 1 giờ, Đánh dấu xong, hoặc Mở trên web.
3. **Hộp thư lưu nhanh (Inbox).** Nhắn bất kỳ điều gì cho bot qua DM thì nó được lưu thành ghi chú. Sau đó phân loại trên web (thành task, ghi chú hoặc sự kiện).
4. **Bản tin sáng.** 1 tin DM lúc 7h gồm lịch hôm nay, task đến hạn/quá hạn, ngày âm, thời tiết (Open-Meteo, miễn phí, không cần key).
5. **Tổng kết tối / nhật ký.** Bot hỏi "Hôm nay thế nào?" và câu trả lời được lưu thành nhật ký theo ngày.
6. **Tổng kết tuần** (tối Chủ nhật): số task xong, ghi chú mới, lịch tuần tới.
7. **ICS feed.** Điện thoại/Google Calendar đăng ký feed này để xem lịch MyCelendar (chỉ đọc).
8. **Tìm kiếm toàn văn** (SQLite FTS5) cho ghi chú, có lệnh `/search` trên Discord.
9. **Backup tự động** file SQLite mỗi giờ lên kênh Discord qua webhook (giống `template-discord-bot`).
10. **Theo dõi thói quen.** Check-in bằng nút trên Discord, xem chuỗi ngày (streak) trên web.
11. **AI (tuỳ chọn, Claude API).** Tóm tắt ghi chú tuần, chuyển câu tự do thành sự kiện.

## 4. Lộ trình (roadmap)

Mỗi phase được chia thành các bước nhỏ, và mỗi bước phải **typecheck + test pass** trước khi sang bước tiếp theo (xem luật trong [CLAUDE.md](../CLAUDE.md)).

### Phase 0: Nền móng ✅

- Monorepo npm workspaces: `packages/shared`, `apps/server`, `apps/web`.
- Server: cấu hình qua `.env` (validate bằng zod), logger, SQLite + Drizzle + migration tự chạy.
- Đăng nhập web bằng mật khẩu (hash scrypt), session lưu DB, cookie httpOnly. Mọi `/api/*` bảo vệ mặc định.
- Discord bot khung: chỉ phản hồi chủ sở hữu, lệnh `/ping`, script đăng ký lệnh.
- Scheduler khung (croner, theo múi giờ), job dọn session hết hạn.
- Notifier trừu tượng (Discord DM / console).
- Web khung: đăng nhập, layout, trang Tổng quan hiển thị trạng thái hệ thống, các trang chờ.

### Phase 1: Lịch & nhắc lịch ✅

- Bảng `events` (mốc nhắc lưu ở cột JSON `reminder_offsets`), `reminder_deliveries`.
- API CRUD sự kiện + truy vấn theo khoảng thời gian.
- Web: lịch tháng/tuần/ngày/danh sách (FullCalendar), form tạo/sửa, kéo thả đổi giờ.
- Bộ máy nhắc lịch: job chạy mỗi phút, tính các mốc nhắc đến hạn, gửi DM, ghi log gửi (khoá chống trùng), gửi bù khi lỡ (tối đa 6 giờ).
- Discord: `/today`, `/week`, `/event add`, `/event delete`, nút Hoãn/Đã biết trên tin nhắc. `/event add` hiểu ngày/giờ tiếng Việt đơn giản ("mai", "thứ 6", "25/12", "9h30", "3h chiều").
- Trang Tổng quan: thẻ "Sắp tới" (7 ngày).
- **Tiêu chí xong:** tạo sự kiện trên web hoặc Discord thì nhận DM đúng giờ. Tắt server qua giờ nhắc rồi bật lại thì nhận tin gửi bù đúng 1 lần.

### Phase 2: Ghi chú & lưu nhanh ✅

- Bảng `notes`, `tags`, `note_tags`, FTS5 `notes_fts` (tìm không dấu, chỉ từ cuối khớp tiền tố).
- Web: danh sách + tìm kiếm + lọc (Hộp thư / đã ghim / tag), soạn thảo markdown có xem trước, tag, ghim, gắn ghi chú với sự kiện, tự lưu.
- Discord: nhắn DM cho bot → lưu vào Hộp thư (nút Hoàn tác), `/note add|list|search|show|delete`.
- Tổng quan: khối Ghi chú; thanh bên: số ghi chú trong Hộp thư.
- **Tiêu chí xong:** nhắn DM cho bot thì ghi chú hiện trong Hộp thư trên web; tìm "di cho" ra "Đi chợ".
- Để sau: lưu tệp đính kèm, ghi chú theo ngày / nhật ký (Phase 7). Chuyển ghi chú Hộp thư thành sự kiện / việc: đã làm ở Phase 3.

### Phase 3: Việc cần làm & bản tin ✅

- Bảng `tasks` (hạn có/không giờ, ưu tiên, nhắc một lần), `settings` (theo nhóm, JSON), `digest_deliveries`.
- Web: trang Việc cần làm (thêm nhanh, nhóm Quá hạn / Hôm nay / Sắp tới / Chưa có hạn / Đã xong), trang Cài đặt (giờ bản tin, thời tiết, xem trước, gửi thử), khối Việc cần làm trên Tổng quan, số việc quá hạn + hôm nay trên thanh bên.
- Bản tin sáng, tổng kết tối (kèm thời tiết Open-Meteo nếu bật); nút "✓" đánh dấu xong ngay trong tin.
- Discord: `/task add|list|done|delete`, `/digest`; `/today` có thêm việc cần làm; nút Xong / Hoãn trên tin nhắc việc.
- Chuyển ghi chú Hộp thư thành việc (web + nút trên Discord) hoặc thành sự kiện (web).
- **Tiêu chí xong:** đặt nhắc cho việc thì nhận DM đúng giờ và bấm "✓ Xong" được; bản tin sáng/tối đến đúng giờ đã đặt, mỗi ngày một lần, kể cả khi server bật lại muộn (trong 3 giờ).
- Để sau: tag cho việc. Việc lặp lại và hiện việc trên trang Lịch: đã làm ở Phase 4.

### Phase 4: Lặp lại & Âm lịch ✅

- Quy tắc lặp dạng JSON có cấu trúc (không dùng RRULE vì cần lặp theo âm lịch): ngày / tuần (chọn thứ) / tháng (theo ngày hoặc thứ X tuần n / cuối) / năm, mỗi N lần, theo âm lịch (tháng / năm), kết thúc theo ngày hoặc số lần. Dùng chung cho sự kiện và việc.
- Sự kiện lặp: bung các lần diễn ra khi truy vấn, nhắc từng lần, sửa / xoá **Chỉ lần này / Lần này và các lần sau / Tất cả các lần** (web + `/event delete ngay:`).
- Việc lặp: xong thì tự tạo việc ở hạn kế tiếp (giờ nhắc dời theo).
- Âm lịch (thuật toán Hồ Ngọc Đức, múi giờ +7): đổi dương ↔ âm, Can Chi, ngày lễ Việt Nam (dương + âm). Hiện trên trang Lịch (ô ngày, tiêu đề tuần / danh sách, ngày lễ), form sự kiện, `/today`, `/week`, bản tin, lệnh `/amlich`; nhập ngày âm `10/3 âm` trên Discord.
- Trang Lịch: lớp **Việc cần làm** (việc có hạn), bật/tắt từng lớp (âm lịch / ngày lễ / việc), sự kiện lặp có dấu ↻ và không kéo thả.
- **Tiêu chí xong:** đặt sự kiện "hằng năm theo âm lịch" thì lịch hiện đúng ngày dương các năm sau và nhắc đúng từng lần; sửa / xoá một lần không ảnh hưởng các lần khác.
- Để sau: kéo thả từng lần của sự kiện lặp, nhập ngày âm trên web (hiện chỉ xem ngày âm của ngày đã chọn), ngày lễ tự định nghĩa (sinh nhật, giỗ riêng thì dùng sự kiện lặp âm lịch).

### Phase 5: Nhập tự nhiên tiếng Việt ✅

- Bộ hiểu câu tiếng Việt (`@mc/shared`, hàm thuần, 131 case test): ngày (cả âm lịch), giờ, buổi, khoảng giờ / ngày, thời lượng, "30 phút nữa", nhắc trước, lặp (hằng ngày / thứ 2-4-6 / mỗi rằm…), địa điểm, tự đoán sự kiện hay việc; gõ không dấu cũng hiểu.
- Lệnh `/nhac` (kèm nút Hoàn tác), nút ⏰ dưới tin lưu nhanh qua DM khi câu có ngày giờ, ô ngày của các lệnh Discord hiểu cụm tự nhiên ("thứ 6 tuần sau").
- Web: ô nhập nhanh trên đầu mọi trang, xem trước ngay khi gõ (tô màu phần đã hiểu), Ctrl+K, Hoàn tác.
- **Tiêu chí xong:** "mai 9h họp nhóm", "thứ 6 tuần sau 14h30 đi khám" tạo đúng sự kiện từ cả web lẫn Discord.
- Để sau: gợi ý tự hoàn thành / lịch sử câu đã nhập, "thứ 2 đầu tiên của tháng", số viết bằng chữ đầy đủ.

### Phase 6: Triển khai & dữ liệu ✅

- Chạy 24/7 trên VPS qua **bot-panel** (loại "Website → API only": pm2 + nginx, domain + HTTPS bằng certbot). Một tiến trình `npm start` phục vụ API, web đã build, bot và scheduler. Hướng dẫn: [DEPLOY.md](DEPLOY.md).
- Sao lưu giống `template-discord-bot` (v0.7.1): mỗi giờ gửi database đã nén + `.env` vào kênh Discord qua `WEBHOOK_BACKUP`. Khôi phục qua thư mục `restore/` lúc khởi động (kiểm tra đủ mảnh + checksum, giữ bản cũ `*.bak-*`), hoặc chọn bản / dán link tin nhắn trên web. Có nút khởi động lại khi chạy dưới pm2.
- ICS: tải file .ics, link đăng ký bí mật cho Google Calendar / iPhone (lặp âm lịch liệt kê từng lần), nhập .ics có xem trước và không tạo trùng.
- Web: trang **Dữ liệu** gom cả ba phần trên.
- **Tiêu chí xong:** chạy 24/7 và mở được bằng HTTPS từ điện thoại; mất VPS vẫn còn bản sao lưu trên Discord; lịch điện thoại thấy sự kiện của MyCelendar.
- Code đã lên GitHub (`TruongDuyKhai/MyCalendar`). Còn lại (chủ dự án làm trên panel): tạo project, điền `.env`, gắn domain, chuyển dữ liệu (xem DEPLOY.md).
- Để sau: đồng bộ hai chiều với Google Calendar (hiện chỉ xuất link chỉ đọc + nhập file), sao lưu lên dịch vụ lưu trữ khác ngoài Discord.

### Phase 7: Mở rộng ✅

Phạm vi chủ dự án chọn: AI tóm tắt (Google AI Studio, key miễn phí), đếm ngược + tổng kết tuần, theo dõi thói quen.

- **Đếm ngược:** đánh dấu sự kiện "⏳ Đếm ngược" (kể cả lặp âm lịch như Tết, giỗ). Thẻ trên Tổng quan, mục trong bản tin sáng.
- **Thói quen:** chọn các thứ trong tuần, đánh dấu mỗi ngày trên web, bằng nút trong tổng kết tối hoặc `/thoiquen`. Chuỗi ngày, kỷ lục, bảng 12 tuần, bù được 30 ngày.
- **Tổng kết tuần:** bản tin thứ ba (mặc định Chủ Nhật 20:00): việc đã xong, thói quen, ghi chú, 7 ngày tới, đếm ngược.
- **Tóm tắt AI:** đoạn tóm tắt bằng Gemini ở đầu tổng kết tuần. Tắt mặc định; cần `GEMINI_API_KEY` và bật trong Cài đặt.
- **Tiêu chí xong:** Chủ Nhật nhận một tin tổng kết tuần đủ các phần; thói quen đánh dấu được từ Discord và web; Tết hiện số ngày còn lại.
- Để sau: nhật ký theo ngày, AI tóm tắt theo yêu cầu (một ghi chú / một tag), gợi ý thói quen từ ghi chú.
- Sau Phase 7 (0.8.1): nhắn DM có ngày giờ là bot tự tạo lịch / việc (cài đặt `dmCapture`), lệnh `/dontin` dọn tin của bot trong DM.
- 0.8.2: thẻ **Thời tiết** trên Tổng quan (hiện tại, 24 giờ, 7 ngày tới; Open-Meteo, tự làm mới mỗi 10 phút), bật / tắt và chọn địa điểm trong Cài đặt.

## 5. Quyết định cần chủ dự án xác nhận

| #   | Câu hỏi                                                   | Mặc định đang dùng                                           | Ảnh hưởng                           |
| --- | --------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------- |
| 1   | Server chạy ở đâu? (PC luôn bật / VPS / Raspberry Pi)     | **VPS qua bot-panel** (pm2 + nginx), chốt ở Phase 6          | Nhắc lịch cần tiến trình chạy 24/7  |
| 2   | Nhận nhắc qua DM hay một kênh riêng trong server Discord? | DM                                                           | Cấu hình notifier                   |
| 3   | Có cần truy cập web từ điện thoại/bên ngoài không?        | **Có**: domain riêng + HTTPS (certbot), `COOKIE_SECURE=true` | Cần HTTPS + cookie secure (Phase 6) |
| 4   | Múi giờ                                                   | `Asia/Ho_Chi_Minh`                                           | Mọi tính toán lịch/nhắc             |
