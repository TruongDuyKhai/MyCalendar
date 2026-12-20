# Triển khai MyCelendar lên bot-panel (VPS)

Mục tiêu: chạy 24/7 trên VPS do bot-panel quản lý (pm2 + nginx + certbot), có HTTPS qua domain riêng, mở được trên điện thoại.

Cách chạy: **một tiến trình Node** phục vụ cả API, web (đã build), Discord bot và scheduler. Trên panel dùng loại project **Website → API only (PM2 + nginx proxy)**: nginx chuyển mọi đường dẫn của domain vào app, certbot cấp SSL.

## 0. Chuẩn bị

1. Code nằm ở repo GitHub `TruongDuyKhai/MyCalendar`, nhánh `main`. `.env`, `data/`, `restore/`, `backup-tmp/`, `*.bak-*` và `package-lock.json` đã nằm trong `.gitignore`, không bao giờ commit những thứ này.
   - Repo **riêng tư** (nên dùng): trên panel vào trang **GitHub Keys** → tạo key (ví dụ tên `mycalendar`) → chép public key. Trên GitHub: repo → Settings → Deploy keys → Add deploy key (chỉ đọc, không tick "Allow write access"). Repo URL ở bước 1 là `git@github.com-mycalendar:TruongDuyKhai/MyCalendar.git`: panel tự thêm alias `github.com-<tên key>` vào `~/.ssh/config`.
   - Repo công khai: Repo URL là `https://github.com/TruongDuyKhai/MyCalendar.git`, không cần key.
2. Trỏ domain (ví dụ `lich.example.com`) về IP của node VPS bằng bản ghi A.
3. VPS cần Node **24** (panel cho chọn phiên bản Node riêng cho từng project).
4. Một **kênh Discord riêng tư** để nhận bản sao lưu, kèm webhook của kênh: Sửa kênh → Tích hợp → Webhook → Tạo → Sao chép URL. Dùng chính webhook đang đặt ở máy cá nhân: bước 4 cần đúng webhook đó để đọc tin sao lưu từ máy. (Mục "Log & backup channels" của panel chỉ có ở Customer project, không dùng cho dự án cá nhân.) Kênh này nhận cả file `.env` (có token bot, mật khẩu đã hash), nên chỉ mình bạn được xem.

## 1. Tạo project trên panel

**Projects → New project**:

| Trường                     | Giá trị                                                                        |
| -------------------------- | ------------------------------------------------------------------------------ |
| Project Type               | **Website**                                                                    |
| Website mode               | **API only (PM2 + nginx proxy)**                                               |
| Source Type                | **Git repository**                                                             |
| Node (VPS)                 | node mà domain trỏ về (bước 0.2)                                               |
| Client / Owner ID          | ID Discord của bạn                                                             |
| Project ID                 | `mycalendar`                                                                   |
| Display Name               | `MyCalendar`                                                                   |
| Customer project           | **tắt** (dự án cá nhân)                                                        |
| Git repository             | **Paste a URL**, URL ở bước 0.1                                                |
| Branch                     | `main`                                                                         |
| Install Command            | `npm install --include=dev && npm run build` (giải thích bên dưới)             |
| Public Port                | để trống (Auto-assign: cổng cho truy cập bằng IP:port, không dùng tới)         |
| API Port (PM2)             | một cổng trống, ví dụ `4310`: cổng app lắng nghe, phải trùng `PORT` ở bước 2   |
| Build Command              | **để trống**: xoá giá trị `npm run build` panel điền sẵn (giải thích bên dưới) |
| Start Command (API Server) | `npm start`                                                                    |
| Max Memory                 | `300M`                                                                         |

Vì sao Install Command và Build Command như vậy (theo mã nguồn panel):

- Lệnh bắt đầu bằng `npm ` thì agent **xoá `node_modules` và `package-lock.json`** rồi cài mới. Vì vậy repo **không commit `package-lock.json`**: lockfile do server tự tạo không bị git theo dõi, nên `git pull` không bao giờ vướng. Đổi lại, mỗi lần cài, npm tính lại phiên bản thư viện theo `package.json` (có thể ra bản vá / bản nhỏ mới hơn máy bạn).
- `--include=dev`: cần Vite để build web.
- `&& npm run build`: với loại API only, **Pull & update from Git** chỉ chạy `git pull` → Install Command → khởi động lại, **không chạy Build Command** (Build Command chỉ chạy lúc tạo project). Ghép build vào đây để mỗi lần cập nhật, web cũng được build lại.
- Build Command **phải để trống**: panel chạy Build Command bằng chính hàm cài đặt ở trên, nên `npm run build` (bắt đầu bằng `npm `) làm agent xoá `node_modules` vừa cài rồi mới build → lỗi `vite: not found`. Build đã nằm trong Install Command.
- Chọn **Website mode** trước rồi mới điền Install Command: mỗi lần đổi mode, panel đặt lại Install Command về `npm install --omit=dev`.

Sau khi tạo, ở tab **Manage** của project:

1. **Node version** → chọn bản 24.x mới nhất → lưu.
2. **Pull & update from Git**: cài lại dependencies bằng Node 24 (`better-sqlite3` là module native, phải cài đúng phiên bản Node).

Lần chạy đầu chưa có `.env` nên app dùng cấu hình mặc định (cổng 3000) và có thể báo lỗi nếu cổng đó bận. Điền `.env` ở bước 2 là hết.

## 2. File `.env` trên server

Tab **Environment** của project, điền (giải thích từng biến ở `.env.example`):

```
NODE_ENV=production
HOST=127.0.0.1
PORT=4310
LOG_LEVEL=info
APP_TIMEZONE=Asia/Ho_Chi_Minh
DATABASE_PATH=data/mycelendar.db

WEBHOOK_BACKUP=<đúng webhook đang dùng ở máy cá nhân>
BACKUP_INTERVAL_HOURS=1

WEB_PASSWORD_HASH=<chép từ .env trên máy bạn, hoặc tạo mới bằng npm run hash-password>
SESSION_TTL_DAYS=30
COOKIE_SECURE=true

DISCORD_TOKEN=
DISCORD_CLIENT_ID=<application id>
DISCORD_OWNER_ID=<id Discord của bạn>
DISCORD_GUILD_ID=

GEMINI_API_KEY=
GEMINI_MODEL=
```

- `PORT` phải trùng **API Port (PM2)** ở bước 1: panel không truyền PORT vào tiến trình, app đọc từ `.env`.
- `HOST=127.0.0.1`: app chỉ nhận kết nối từ nginx trên cùng máy, không lộ ra Internet.
- `GEMINI_API_KEY` (tuỳ chọn): key Google AI Studio cho đoạn tóm tắt AI trong Tổng kết tuần. Bỏ trống = tắt. Có key vẫn phải bật trong trang Cài đặt.
- `DISCORD_TOKEN` **để trống** tới bước 5: máy cá nhân vẫn đang chạy bot, hai nơi cùng chạy sẽ nhắc trùng.
- `COOKIE_SECURE=true`: chỉ đăng nhập được qua `https://<domain>` (bước 3). Mở bằng `http://IP:port` thì trình duyệt bỏ cookie phiên, trang đăng nhập báo "trình duyệt không lưu phiên đăng nhập". Muốn dùng tạm bằng IP trước khi có domain: đặt `COOKIE_SECURE=false` và Restart, nhưng mật khẩu và cookie đi qua mạng **không mã hoá**; có domain thì đặt lại `true`.

Tab **Manage** → **Restart instance** sau mỗi lần sửa `.env`.

## 3. Domain + HTTPS

Tab **Manage** → thẻ **Website** → **Add custom domain + SSL** → điền Domain và email Let's Encrypt → **Save & issue SSL**.

Sau đó thẻ **Custom nginx config** hiện ra. Thêm dòng sau rồi lưu (nginx tự reload):

```
client_max_body_size 12m;
```

Mặc định nginx chỉ nhận request tối đa 1 MB, nên nhập file .ics lớn hơn sẽ bị từ chối (lỗi 413).

Từ giờ chỉ mở web bằng `https://<domain>`. Vì `COOKIE_SECURE=true`, mở bằng `http://` hoặc `IP:port` sẽ không đăng nhập được. Thử: `https://<domain>/api/system/health` trả `{"status":"ok",…}`, đăng nhập được.

## 4. Chuyển dữ liệu từ máy đang chạy

Làm liền một mạch, để không có thay đổi nào bị bỏ sót:

1. Máy cá nhân (web `localhost`): **Dữ liệu → Sao lưu ngay**. Trong kênh sao lưu trên Discord, chuột phải tin backup mới nhất → **Copy Message Link**.
2. Dừng `npm run dev` trên máy cá nhân (Ctrl+C). Từ giờ không sửa dữ liệu ở máy cá nhân nữa.
3. Web mới (`https://<domain>`): **Dữ liệu** → dán link vào ô "Khôi phục từ link tin nhắn backup" → **không** tick "Khôi phục cả .env" (`.env` của máy cá nhân là cấu hình dev) → **Kiểm tra & chuẩn bị** → **Khởi động lại ngay** (có nút này vì app chạy dưới pm2).
   - Danh sách bản sao lưu trên VPS trống là bình thường: danh sách lưu riêng ở từng server (`data/backup-index.json`), nên dùng link.
4. Đăng nhập lại (phiên đăng nhập nằm trong dữ liệu vừa khôi phục), kiểm tra lịch, ghi chú, việc cần làm đã đủ.

## 5. Bật bot trên VPS (chỉ chạy bot ở MỘT nơi)

Cùng một `DISCORD_TOKEN` chạy ở hai nơi thì cả hai bot cùng nhận lệnh, và nhắc lịch bị gửi hai lần (mỗi nơi có database và scheduler riêng).

1. Máy cá nhân: trong `.env`, để trống `DISCORD_TOKEN` và xoá `WEBHOOK_BACKUP`, **trước khi** chạy lại `npm run dev` (web localhost vẫn dùng để thử được).
2. VPS: tab **Environment** → điền `DISCORD_TOKEN` → **Restart instance**.

Lệnh slash đã đăng ký global nên **không cần** đăng ký lại. Chỉ chạy `npm run discord:register` khi thêm/đổi lệnh, và chạy ở một nơi là đủ.

## 6. Kiểm tra sau khi triển khai

- Trang **Tổng quan** cho thấy Discord "đã kết nối". Gõ `/today` trong Discord.
- Tab **Logs** có dòng "Hẹn giờ sao lưu: lần đầu sau 1 phút…". Một phút sau, kênh sao lưu nhận tin nhắn mới, và trang **Dữ liệu** ghi "Lần gần nhất … ✓".
- Tạo một sự kiện thử có nhắc sau vài phút, kiểm tra DM đến đúng giờ, rồi xoá sự kiện.
- Đăng ký lịch: **Dữ liệu → Tạo link đăng ký** → chép link → Google Calendar (máy tính) → Thêm lịch → Từ URL.

## 7. Cập nhật phiên bản mới

1. Nên **Sao lưu ngay** trước khi cập nhật.
2. Push code lên GitHub → panel: tab **Manage** → **Pull & update from Git** (`git pull` → Install Command: cài + build web → khởi động lại).
3. Migration database tự chạy khi khởi động.
4. Bản có lệnh Discord mới (ví dụ 0.8.0 thêm `/thoiquen` và lựa chọn "Tổng kết tuần" của `/digest`): chạy `npm run discord:register` một lần (tab **Terminal** của panel, hoặc máy cá nhân có cùng `DISCORD_TOKEN` / `DISCORD_CLIENT_ID`).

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

| Hiện tượng                                                                    | Nguyên nhân / cách xử lý                                                                                                                                                                                         |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `better-sqlite3 … compiled against a different Node.js`                       | Dependencies cài bằng Node khác: đặt Node 24 rồi **Pull & update from Git**.                                                                                                                                     |
| Tạo project lỗi `vite: not found`                                             | Build Command chưa để trống (panel xoá `node_modules` trước khi chạy nó), hoặc Install Command thiếu `--include=dev` / bị đặt lại về `npm install --omit=dev` khi đổi Website mode. Tạo lại project theo bước 1. |
| `git pull` báo "local changes … would be overwritten" với `package-lock.json` | Server còn bản lockfile cũ do git theo dõi (clone trước khi bỏ lockfile khỏi repo): ở tab **Terminal** chạy `git checkout -- package-lock.json` rồi Pull lại.                                                    |
| Cài mới trên server lỗi do thư viện vừa ra bản mới                            | Phiên bản được tính lại mỗi lần cài. Báo lỗi để sửa `package.json` (khoá phiên bản thư viện đó).                                                                                                                 |
| Cập nhật xong mà web vẫn là bản cũ                                            | Install Command thiếu `&& npm run build` (bước 1).                                                                                                                                                               |
| 502 Bad Gateway                                                               | App chưa chạy, hoặc `PORT` trong `.env` khác API Port (PM2). Xem tab **Logs**.                                                                                                                                   |
| Nhập đúng mật khẩu nhưng báo "trình duyệt không lưu phiên đăng nhập"          | Đang mở bằng `http://` hoặc `IP:port` trong khi `COOKIE_SECURE=true`: mở bằng `https://<domain>`, hoặc tạm đặt `COOKIE_SECURE=false` (xem bước 2).                                                               |
| Nhập .ics báo "File quá lớn: máy chủ web (nginx)"                             | Thiếu `client_max_body_size` ở bước 3.                                                                                                                                                                           |
| Trang Dữ liệu: "Sao lưu thất bại: Webhook trả về 404"                         | Webhook đã bị xoá: tạo webhook mới, sửa `WEBHOOK_BACKUP`, restart.                                                                                                                                               |
| "Webhook sao lưu không đọc được tin nhắn này"                                 | Tin do webhook khác gửi (webhook cũ, máy khác): khôi phục thủ công qua `restore/`.                                                                                                                               |
| Đặt file vào `restore/` rồi restart mà dữ liệu không đổi                      | Xem trang Dữ liệu hoặc log dòng `[backup]`: thiếu mảnh / checksum sai thì không khôi phục.                                                                                                                       |
| Nhắc lịch / bản tin Discord bị gửi 2 lần                                      | Bot đang chạy ở 2 nơi (bước 5).                                                                                                                                                                                  |
| `Cấu hình .env không hợp lệ`                                                  | Log khởi động ghi rõ biến nào sai.                                                                                                                                                                               |
