# MyCelendar

Hệ thống lịch & ghi chú **cá nhân** (một người dùng): nhắc lịch qua **Discord bot**, quản lý trên **website**.

- Kế hoạch & lộ trình: [docs/PLAN.md](docs/PLAN.md)
- Kiến trúc & quy ước code: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Lịch sử thay đổi: [docs/CHANGELOG.md](docs/CHANGELOG.md)
- Chạy 24/7 trên VPS (bot-panel, domain HTTPS): [docs/DEPLOY.md](docs/DEPLOY.md)

## Yêu cầu

- Node.js **24+** (đã kiểm tra với 24.22), npm 11+

## Cài đặt nhanh

```powershell
npm install
```

1. Tạo file `.env` từ mẫu (nếu chưa có): `Copy-Item .env.example .env`
2. Tạo mật khẩu đăng nhập web:
   ```powershell
   npm run hash-password
   ```
   Dán dòng `WEB_PASSWORD_HASH=...` mà lệnh in ra vào `.env`.
3. Chạy chế độ dev:
   ```powershell
   npm run dev
   ```
   Mở http://localhost:5173 và đăng nhập. (API chạy ở http://127.0.0.1:3000; Vite tự chuyển `/api` sang đó.)

Bot Discord là tuỳ chọn: bỏ trống `DISCORD_TOKEN` thì server vẫn chạy, thông báo được ghi ra log.

## Thiết lập Discord bot

1. Vào https://discord.com/developers/applications và chọn **New Application**.
2. Tab **Bot**, bấm **Reset Token**, copy giá trị vào `DISCORD_TOKEN`. _Không cần_ bật Privileged Gateway Intents.
3. Tab **General Information**: copy **Application ID** vào `DISCORD_CLIENT_ID`.
4. Trong app Discord: **User Settings → Advanced → Developer Mode** (bật), rồi chuột phải vào tên mình → **Copy User ID** và dán vào `DISCORD_OWNER_ID`.
5. Mời bot vào một server riêng của bạn (bot phải chung server thì mới nhắn DM cho bạn được). Mở link sau, thay `<CLIENT_ID>`:
   ```
   https://discord.com/oauth2/authorize?client_id=<CLIENT_ID>&scope=bot+applications.commands&permissions=0
   ```
   Đảm bảo bạn cho phép nhận tin nhắn trực tiếp từ thành viên server đó (Privacy Settings của server).
6. Đăng ký slash command rồi khởi động lại server:
   ```powershell
   npm run discord:register
   ```
   - Bỏ trống `DISCORD_GUILD_ID` (nên dùng): lệnh là global, gõ được cả trong DM với bot lẫn trong server.
   - Đặt `DISCORD_GUILD_ID`: lệnh chỉ gõ được trong server đó, không gõ được trong DM.
   - Mỗi lần chạy, script gỡ bộ lệnh của chế độ còn lại để lệnh không hiện trùng. Nếu Discord chưa hiện lệnh mới thì tải lại Discord (Ctrl+R).
7. Gõ `/ping` để kiểm tra.

Mỗi khi thêm hoặc đổi lệnh (ví dụ sau khi cập nhật phiên bản), chạy lại `npm run discord:register`.

## Dùng trên Discord

| Lệnh            | Tác dụng                                                                                                                                                                                                                                                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/nhac`         | **Thêm nhanh bằng một câu**: `mai 9h họp nhóm`, `thứ 6 tuần sau 14h30 đi khám ở BV Bạch Mai`, `30 phút nữa gọi mẹ`, `mỗi sáng 7h uống thuốc`, `giỗ ông 10/3 âm hằng năm`, `nộp báo cáo hạn cuối tháng`. Tự đoán sự kiện hay việc (`loai` để chọn). Trả lời kèm nút Hoàn tác                                                                                             |
| `/today`        | Lịch và việc cần làm hôm nay                                                                                                                                                                                                                                                                                                                                            |
| `/week`         | Lịch 7 ngày tới                                                                                                                                                                                                                                                                                                                                                         |
| `/event add`    | Thêm sự kiện. `ngay`: `hôm nay`, `mai`, `mốt`, `thứ 6`, `cn`, `25/12`, `25/12/2027`… hoặc **âm lịch** `10/3 âm`, `15/8 âl`. `gio`: `9h`, `9h30`, `14:00`, `3h chiều`… (bỏ trống thì là sự kiện cả ngày). `lap`: hằng ngày / T2–T6 / hằng tuần / hằng tháng / hằng năm / hằng tháng hoặc hằng năm **theo âm lịch**. Thêm được thời lượng, nhắc trước, địa điểm, ghi chú. |
| `/event delete` | Xoá sự kiện theo ID (ID hiện ở `/today`, `/week`). Sự kiện lặp: thêm `ngay` để chỉ xoá lần đó, `pham-vi` = "Lần này và các lần sau" để xoá từ lần đó trở đi                                                                                                                                                                                                             |
| `/note add`     | Thêm ghi chú (nội dung markdown, `#tag` trong nội dung tự thành tag; có thể thêm tiêu đề, tag, ghim)                                                                                                                                                                                                                                                                    |
| `/note list`    | Ghi chú gần đây, lọc theo Hộp thư / đã ghim / tag                                                                                                                                                                                                                                                                                                                       |
| `/note search`  | Tìm ghi chú (gõ không dấu cũng được)                                                                                                                                                                                                                                                                                                                                    |
| `/note show`    | Xem toàn bộ một ghi chú theo ID                                                                                                                                                                                                                                                                                                                                         |
| `/note delete`  | Xoá ghi chú theo ID                                                                                                                                                                                                                                                                                                                                                     |
| `/task add`     | Thêm việc cần làm. `han` / `gio` đọc như `/event add` (chỉ có giờ thì hạn là hôm nay), `uu-tien`, `nhac` = nhắc trước hạn bao nhiêu phút (hạn không giờ thì tính từ 8:00), `lap` (cần có hạn: xong việc thì tự tạo việc ở hạn kế tiếp), `ghi-chu`                                                                                                                       |
| `/task list`    | Việc quá hạn + hôm nay (mặc định), tất cả, hoặc đã xong gần đây                                                                                                                                                                                                                                                                                                         |
| `/task done`    | Đánh dấu xong theo ID                                                                                                                                                                                                                                                                                                                                                   |
| `/task delete`  | Xoá việc theo ID                                                                                                                                                                                                                                                                                                                                                        |
| `/thoiquen`     | Thói quen hôm nay: chuỗi ngày và nút đánh dấu đã làm                                                                                                                                                                                                                                                                                                                    |
| `/digest`       | Xem ngay bản tin sáng / tổng kết tối / tổng kết tuần                                                                                                                                                                                                                                                                                                                    |
| `/amlich`       | Âm lịch, Can Chi, đếm ngược Tết và ngày lễ 45 ngày tới. `ngay` bỏ trống = hôm nay; nhập được ngày dương (`25/12`, `mai`) hoặc âm (`15/8 âm`)                                                                                                                                                                                                                            |
| `/dontin`       | Dọn tin nhắn của bot trong DM: cũ hơn hôm nay (mặc định), cũ hơn 7 ngày hoặc tất cả. Giữ tin đã ghim; không xoá được tin của bạn                                                                                                                                                                                                                                        |
| `/ping`         | Kiểm tra bot                                                                                                                                                                                                                                                                                                                                                            |

**Nhắn tin cho bot (DM), không cần lệnh:** câu có ngày giờ rõ ràng như `mai 9h họp nhóm`, `thứ 6 nộp báo cáo`, `mỗi sáng 7h uống thuốc` được tạo luôn thành sự kiện / việc, kèm nút **Hoàn tác** và **📝 Giữ làm ghi chú** (nếu bot hiểu sai ý). Tin khác (không có thời gian, có `#tag`, hoặc bắt đầu bằng `!`) được lưu thành ghi chú trong **Hộp thư**. Tắt chế độ tự hiểu ở trang Cài đặt nếu muốn mọi tin đều thành ghi chú. Xử lý Hộp thư trên trang Ghi chú của web.

Sau khi cập nhật phiên bản có lệnh mới, chạy lại `npm run discord:register`.

**Nhập nhanh:** trên web, ô ở đầu mọi trang (phím tắt **Ctrl+K**) nhận cùng kiểu câu như `/nhac`. Gõ tới đâu xem trước tới đó: ngày, giờ, lặp, nhắc, địa điểm, ngày âm, và đoán là sự kiện hay việc. Enter để tạo, có nút Hoàn tác. Tin lưu nhanh qua DM mà có ngày giờ ("mai 8h đi chợ") sẽ có thêm nút **⏰ Thành lịch / Thành việc**. Gõ không dấu cũng được.

**Việc cần làm & bản tin:** việc có giờ nhắc sẽ được DM đúng giờ kèm nút **✓ Xong**, **Hoãn 1 giờ**, **Nhắc lại ngày mai**. Mỗi sáng (mặc định 7:00) bot gửi **bản tin sáng** (lịch, việc quá hạn / đến hạn, Hộp thư, thời tiết), mỗi tối (mặc định 21:00) gửi **tổng kết** (việc đã xong / còn lại, lịch và việc ngày mai). Đổi giờ, tắt bản tin, bật thời tiết và chọn thành phố ở trang **Cài đặt** trên web. Tin lưu nhanh qua DM có thêm nút **✅ Thành việc cần làm**.

**Thời tiết:** trang Tổng quan có thẻ **Thời tiết** (nhiệt độ hiện tại, cảm giác như, độ ẩm, gió, UV, giờ mặt trời mọc / lặn, 24 giờ và 7 ngày tới), tự làm mới mỗi 10 phút. Nguồn Open-Meteo: miễn phí, không cần API key, server chỉ gửi toạ độ địa điểm. Chọn thành phố (hoặc nhập toạ độ) và bật / tắt thẻ ở trang **Cài đặt**; cùng địa điểm đó dùng cho dòng thời tiết trong bản tin.

**Lặp lại & âm lịch:** sự kiện và việc cần làm lặp được theo ngày / tuần (chọn thứ) / tháng (theo ngày hoặc "Thứ X tuần thứ n / cuối cùng") / năm, mỗi N lần, và **theo âm lịch** (giỗ, rằm, mùng 1…); kết thúc vào một ngày hoặc sau số lần. Sửa / xoá một lần của sự kiện lặp trên web sẽ hỏi phạm vi: **Chỉ lần này**, **Lần này và các lần sau**, **Tất cả các lần**. Trang Lịch hiện ngày âm lịch, ngày lễ Việt Nam và việc có hạn (bật/tắt từng lớp). Bản tin sáng và `/today`, `/week` ghi kèm ngày âm và ngày lễ.

**Thói quen & tổng kết tuần:** trang **Thói quen** trên web: chọn các thứ trong tuần, đánh dấu mỗi ngày, xem chuỗi ngày và bảng 12 tuần (bấm ô để đánh dấu bù, tối đa 30 ngày). Tổng kết tối có nút đánh dấu thói quen. Mỗi tuần (mặc định Chủ Nhật 20:00) bot gửi **Tổng kết tuần**. Sự kiện đánh dấu **⏳ Đếm ngược** hiện số ngày còn lại trên Tổng quan và bản tin sáng.

**Tóm tắt bằng AI (tuỳ chọn):** đặt `GEMINI_API_KEY` (tạo miễn phí tại Google AI Studio) trong `.env`, khởi động lại, rồi bật "Thêm đoạn tóm tắt bằng AI" ở trang Cài đặt. Khi bật, nội dung ghi chú, việc và thói quen trong tuần được gửi cho Google; với key miễn phí, Google có thể dùng dữ liệu này để cải thiện sản phẩm.

**Dữ liệu** (trang Dữ liệu trên web):

- **Sao lưu:** đặt `WEBHOOK_BACKUP` (webhook của một kênh Discord riêng tư) trong `.env`. Mỗi giờ (`BACKUP_INTERVAL_HOURS`) server gửi một tin nhắn vào kênh đó: database đã nén + file `.env`. Có nút **Sao lưu ngay** và danh sách các bản gần đây.
- **Khôi phục:** chọn một bản trong danh sách hoặc dán link tin nhắn backup, rồi khởi động lại. Không cần web: đặt các file của tin nhắn vào thư mục `restore/` rồi khởi động lại. Dữ liệu cũ được giữ thành `*.bak-<thời điểm>`; thiếu mảnh hoặc file hỏng thì không thay gì. Chi tiết: [docs/DEPLOY.md](docs/DEPLOY.md#sao-lưu--khôi-phục).
- **Đăng ký lịch:** tạo link `.ics` bí mật rồi thêm vào Google Calendar / lịch iPhone để thấy sự kiện của MyCelendar trên điện thoại. Cũng có thể tải file `.ics`.
- **Nhập .ics:** nhập file xuất từ Google Calendar, Outlook…, xem trước từng sự kiện trước khi nhập. Nhập lại cùng file không tạo trùng.

Nhắc lịch được gửi qua DM kèm nút **Hoãn 10 phút**, **Hoãn 1 giờ**, **Đã biết**. Nếu server tắt qua giờ nhắc, tin nhắc được gửi bù khi server bật lại (trong vòng 6 giờ) và không bao giờ gửi trùng. Sự kiện cả ngày được nhắc lúc 8:00.

## Các lệnh

| Lệnh                             | Tác dụng                                                                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                    | Chạy server (tự reload) + web (Vite)                                                                                                                        |
| `npm run check`                  | Typecheck toàn bộ + chạy test                                                                                                                               |
| `npm run typecheck` / `npm test` | Từng bước riêng                                                                                                                                             |
| `npm run db:generate`            | Sinh migration sau khi sửa schema DB                                                                                                                        |
| `npm run hash-password`          | Tạo `WEB_PASSWORD_HASH`                                                                                                                                     |
| `npm run discord:register`       | Đăng ký slash command                                                                                                                                       |
| `npm run build` rồi `npm start`  | Chạy production: đặt `NODE_ENV=production` trong `.env`, server phục vụ luôn web trên cổng `PORT`. Chạy 24/7 trên VPS: xem [docs/DEPLOY.md](docs/DEPLOY.md) |

## Cấu trúc

```
packages/shared   # Schema zod + kiểu dữ liệu API dùng chung
apps/server       # API (Hono) + Discord bot + scheduler, SQLite (Drizzle)
apps/web          # React + Vite + Tailwind
docs/             # Kế hoạch, kiến trúc, changelog
data/             # File SQLite (không commit)
restore/          # Đặt file backup vào để khôi phục khi khởi động (không commit)
```
