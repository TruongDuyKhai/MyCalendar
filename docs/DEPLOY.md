# Triển khai MyCelendar lên bot-panel (VPS)

Mục tiêu: chạy 24/7 trên VPS do bot-panel quản lý (pm2 + nginx + certbot), có HTTPS qua domain riêng, mở được trên điện thoại.

Cách chạy: **một tiến trình Node** phục vụ cả API, web (đã build), Discord bot và scheduler. Trên panel dùng loại project **Website → API only (PM2 + nginx proxy)**: nginx chuyển mọi đường dẫn của domain vào app, certbot cấp SSL.

## 0. Chuẩn bị

1. Code nằm ở repo GitHub `TruongDuyKhai/MyCalendar`, nhánh `main`. `.env`, `data/`, `restore/`, `backup-tmp/`, `*.bak-*` đã nằm trong `.gitignore`, không bao giờ commit những thứ này.
   - Repo **riêng tư** (nên dùng): trên panel vào trang **GitHub Keys** → tạo key (ví dụ tên `mycalendar`) → chép public key. Trên GitHub: repo → Settings → Deploy keys → Add deploy key (chỉ đọc, không tick "Allow write access"). Repo URL ở bước 1 là `git@github.com-mycalendar:TruongDuyKhai/MyCalendar.git`: panel tự thêm alias `github.com-<tên key>` vào `~/.ssh/config`.
   - Repo công khai: Repo URL là `https://github.com/TruongDuyKhai/MyCalendar.git`, không cần key.
2. Trỏ domain (ví dụ `lich.example.com`) về IP của node VPS bằng bản ghi A.
3. VPS cần Node **24** (panel cho chọn phiên bản Node riêng cho từng project).
4. Một **kênh Discord riêng tư** để nhận bản sao lưu, kèm webhook của kênh: Sửa kênh → Tích hợp → Webhook → Tạo → Sao chép URL. (Nếu panel tạo sẵn kênh backup cho project ở mục "Log & backup channels" thì dùng luôn, panel tự điền `WEBHOOK_BACKUP`.) Kênh này nhận cả file `.env` (có token bot, mật khẩu đã hash), nên chỉ mình bạn được xem.

## 1. Tạo project trên panel

Projects → Create → Type **Website**, mode **API only (PM2 + nginx proxy)**:

| Trường          | Giá trị                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------- |
| Repo URL        | xem bước 0.1 (khác nhau giữa repo riêng tư và công khai)                                      |
| Branch          | `main`                                                                                        |
| Install command | `npm install --include=dev` (bắt buộc `--include=dev`: cần Vite để build web)                 |
| Build command   | `npm run build`                                                                               |
| Start command   | `npm start`                                                                                   |
| API port        | một cổng trống, ví dụ `4310`: cổng app lắng nghe trên 127.0.0.1, phải trùng `PORT` trong .env |
| Port            | để trống (panel tự gán; cổng nginx cho truy cập IP:port, không dùng tới)                      |
| Memory          | `300M`                                                                                        |

Sau khi tạo, ở trang project:

1. **Node version** → chọn bản 24.x mới nhất → lưu.
2. Cài lại dependencies (Reinstall / Rebuild) để `better-sqlite3` (module native) được cài đúng cho Node 24.

## 2. File `.env` trên server

Mở trình sửa `.env` của project trên panel, điền (xem giải thích từng biến ở `.env.example`):

```
NODE_ENV=production
HOST=127.0.0.1
PORT=4310
LOG_LEVEL=info
APP_TIMEZONE=Asia/Ho_Chi_Minh
DATABASE_PATH=data/mycelendar.db

WEBHOOK_BACKUP=<URL webhook của kênh sao lưu>
BACKUP_INTERVAL_HOURS=1

WEB_PASSWORD_HASH=<chép từ .env trên máy bạn, hoặc tạo mới bằng npm run hash-password>
SESSION_TTL_DAYS=30
COOKIE_SECURE=true

DISCORD_TOKEN=<token bot>
DISCORD_CLIENT_ID=<application id>
DISCORD_OWNER_ID=<id Discord của bạn>
DISCORD_GUILD_ID=
```

- `PORT` phải trùng **API port** ở bước 1 (panel không truyền PORT vào tiến trình, app đọc từ `.env`).
- `HOST=127.0.0.1`: app chỉ nhận kết nối từ nginx trên cùng máy, không lộ ra Internet.

Bấm Restart sau khi sửa `.env`.

## 3. Domain + HTTPS

Trang project → Domain: thêm domain, bật SSL. Thêm vào phần cấu hình nginx tuỳ chỉnh của site (Edit config):

```
client_max_body_size 12m;
```

Mặc định nginx chỉ nhận request tối đa 1 MB, nên nhập file .ics lớn hơn sẽ bị từ chối (lỗi 413).

Từ giờ chỉ mở web bằng `https://<domain>`. Vì `COOKIE_SECURE=true`, mở bằng `http://` hoặc `IP:port` sẽ không đăng nhập được.

## 4. Chuyển dữ liệu từ máy đang chạy

Dùng chính cơ chế sao lưu / khôi phục (xem mục cuối):

1. Chép dòng `WEBHOOK_BACKUP=…` của server sang `.env` trên máy hiện tại, khởi động lại `npm run dev`.
2. Trên máy hiện tại (web `localhost`): **Dữ liệu → Sao lưu ngay**. Một tin nhắn backup xuất hiện trong kênh.
3. Trên web mới (`https://<domain>`): **Dữ liệu** → bản vừa gửi hiện trong danh sách (cùng webhook) → **Khôi phục…** → **không** tick "Khôi phục cả .env" (`.env` của máy cá nhân là cấu hình dev) → **Thay dữ liệu bằng bản này** → **Khởi động lại ngay** (có nút này vì app chạy dưới pm2). Bản không có trong danh sách thì dán link tin nhắn (chuột phải tin nhắn → Copy Message Link) vào ô bên dưới.
4. Đăng nhập lại nếu bị hỏi (phiên đăng nhập nằm trong dữ liệu vừa khôi phục).
5. Xoá `WEBHOOK_BACKUP` khỏi `.env` trên máy cá nhân, để máy đó không gửi bản sao lưu vào cùng kênh nữa.

## 5. Chỉ chạy bot ở MỘT nơi

**Quan trọng.** Cùng một `DISCORD_TOKEN` chạy ở hai nơi sẽ gây hai hậu quả: cả hai bot cùng nhận lệnh, và nhắc lịch bị gửi hai lần (mỗi nơi có database và scheduler riêng). Sau khi VPS chạy ổn:

- Trên máy cá nhân, để trống `DISCORD_TOKEN` trong `.env` (web localhost vẫn chạy để thử), hoặc tạo một bot Discord khác chỉ để phát triển.
- Lệnh slash đã đăng ký global nên **không cần** đăng ký lại. Chỉ chạy `npm run discord:register` khi thêm/đổi lệnh, và chạy ở một nơi là đủ.

## 6. Kiểm tra sau khi triển khai

- `https://<domain>/api/system/health` trả `{"status":"ok",…}`.
- Đăng nhập web. Trang **Tổng quan** phải cho thấy Discord "đã kết nối".
- Log khởi động có dòng "Hẹn giờ sao lưu: lần đầu sau 1 phút…". Một phút sau, kênh sao lưu nhận tin nhắn đầu tiên, và trang **Dữ liệu** ghi "Lần gần nhất … ✓".
- Đăng ký lịch: **Dữ liệu → Tạo link đăng ký** → chép link → Google Calendar (máy tính) → Thêm lịch → Từ URL.

## 7. Cập nhật phiên bản mới

1. Nên **Sao lưu ngay** trước khi cập nhật.
2. Push code lên repo → trên panel: Pull / Rebuild & Restart (cài dependencies → build web → khởi động lại).
3. Migration database tự chạy khi khởi động. Server đọc `apps/web/dist` lúc khởi động, nên luôn build xong mới restart (Rebuild & Restart của panel làm đúng thứ tự này).

## Sao lưu & khôi phục

Cùng cơ chế và cùng định dạng file với `template-discord-bot` (`BACKUP.md` của template), nên mọi bot khôi phục theo một cách.

**Sao lưu.** Lần đầu 1 phút sau khi app khởi động, sau đó mỗi `BACKUP_INTERVAL_HOURS` giờ (mặc định 1). Mỗi lượt gửi **một tin nhắn** vào kênh của `WEBHOOK_BACKUP`:

```
20261218-0630__b7f3a1c9__env.txt
20261218-0630__b7f3a1c9__000-of-001.gz
```

- Database được chụp bằng `VACUUM INTO` (nhất quán khi đang ghi, gộp cả WAL), nén gzip, cắt mảnh 9 MB, tối đa 9 mảnh (~370 MB database).
- Tên file gồm thời điểm UTC, 8 ký tự đầu SHA-256 của database chưa nén, và số thứ tự mảnh.
- Gửi qua webhook nên vẫn sao lưu được khi bot Discord không đăng nhập được. Lỗi (mạng, webhook bị xoá) chỉ ghi log, app chạy tiếp, thử lại lượt sau.
- Trang **Dữ liệu** có nút **Sao lưu ngay** và 20 bản gần nhất. Danh sách nằm ở `data/backup-index.json`, ngoài database nên khôi phục không làm mất nó.

**Khôi phục bằng web.** Trang **Dữ liệu** → chọn bản trong danh sách → **Khôi phục…**, hoặc dán link tin nhắn. Server tải file qua chính webhook đó, kiểm tra đủ mảnh, checksum và đúng database MyCelendar, rồi đặt file vào `restore/`. Sau đó bấm **Khởi động lại ngay**. Webhook chỉ đọc được tin do chính nó gửi; tin của webhook khác thì làm cách thủ công bên dưới.

**Khôi phục thủ công** (web không mở được). Tải mọi file của tin nhắn backup, đặt vào thư mục `restore/` của project trên server (bỏ `env.txt` nếu muốn giữ `.env` hiện tại), rồi Restart trên panel.

**Khi khởi động** (trước khi đọc `.env`), nếu `restore/` có file:

- chỉ dùng bản mới nhất;
- thiếu mảnh, checksum sai, không phải database MyCelendar, hoặc thuộc phiên bản code mới hơn → **không đụng vào gì**, app chạy với dữ liệu hiện có, file giữ nguyên trong `restore/` (bổ sung mảnh thiếu rồi restart lại); trang **Dữ liệu** ghi rõ lý do;
- đủ và đúng → database cũ (kèm `-wal`/`-shm`) đổi tên thành `data/mycelendar.db.bak-<ts>`, `.env` cũ thành `.env.bak-<ts>` (chỉ khi có `env.txt`), đặt bản khôi phục vào chỗ, rồi **xoá file nguồn** trong `restore/`. Lần restart sau không có gì xảy ra.

Các file `*.bak-*` không tự xoá: kiểm tra dữ liệu ổn rồi tự xoá.

## Sự cố thường gặp

| Hiện tượng                                               | Nguyên nhân / cách xử lý                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `better-sqlite3 … compiled against a different Node.js`  | Dependencies cài bằng Node khác: đặt Node 24 rồi cài lại (xoá `node_modules`).                    |
| Build lỗi `vite: not found`                              | Install command thiếu `--include=dev`.                                                            |
| 502 Bad Gateway                                          | App chưa chạy, hoặc `PORT` trong `.env` khác API port. Xem log của project trên panel.            |
| Đăng nhập xong lại bị đưa về trang đăng nhập             | Đang mở bằng `http://` hoặc `IP:port` trong khi `COOKIE_SECURE=true`: mở bằng `https://<domain>`. |
| Nhập .ics báo "File quá lớn: máy chủ web (nginx)"        | Thiếu `client_max_body_size` ở bước 3.                                                            |
| Trang Dữ liệu: "Sao lưu thất bại: Webhook trả về 404"    | Webhook đã bị xoá: tạo webhook mới, sửa `WEBHOOK_BACKUP`, restart.                                |
| "Webhook sao lưu không đọc được tin nhắn này"            | Tin do webhook khác gửi (webhook cũ, máy khác): khôi phục thủ công qua `restore/`.                |
| Đặt file vào `restore/` rồi restart mà dữ liệu không đổi | Xem trang Dữ liệu hoặc log dòng `[backup]`: thiếu mảnh / checksum sai thì không khôi phục.        |
| Nhắc lịch / bản tin Discord bị gửi 2 lần                 | Bot đang chạy ở 2 nơi (bước 5).                                                                   |
| `Cấu hình .env không hợp lệ`                             | Log khởi động ghi rõ biến nào sai.                                                                |
