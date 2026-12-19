# CLAUDE.md: MyCelendar

Hệ thống lịch + ghi chú cá nhân (1 người dùng), gồm Discord bot và website. Trao đổi với chủ dự án bằng **tiếng Việt**.

Đọc trước khi làm: [docs/PLAN.md](docs/PLAN.md) (lộ trình), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (kiến trúc + quy ước), [docs/CHANGELOG.md](docs/CHANGELOG.md) (đã làm gì).

## Luật project (do chủ dự án đặt, sẽ được bổ sung thêm)

1. **Tính toán kỹ trước khi làm.** Trước mỗi thay đổi phải đọc code liên quan, kiểm tra API thật của thư viện (đọc type definitions trong `node_modules` khi dùng API mới hoặc major version mới, không đoán), lên danh sách file sẽ sửa. Mục tiêu là làm đúng ngay lần đầu, tránh tốn quota cho các vòng sửa lỗi.
2. **Tổng hợp sau mỗi lần chỉnh sửa/nâng cấp thành công.** Thêm một mục vào đầu `docs/CHANGELOG.md` (theo mẫu có sẵn) và báo lại cho chủ dự án đầy đủ: đã thêm/sửa/xoá gì, file nào, cách dùng, còn gì chưa làm hoặc chưa kiểm chứng.

## Định nghĩa "xong" (bắt buộc trước khi báo hoàn thành)

- `npm run typecheck` pass (cả 3 workspace).
- `npm test` pass; logic mới (nhất là thời gian/nhắc lịch) phải có test.
- Nếu đổi schema DB: đã chạy `npm run db:generate` và commit file migration.
- Chạy thử thật phần vừa làm (khởi động server / gọi API / mở web) khi có thể.
- Đã cập nhật CHANGELOG (+ PLAN/ARCHITECTURE nếu thay đổi thiết kế).

## Lệnh

```
npm run dev              # server (3000) + web (5173)
npm run typecheck        # tsc --noEmit cho mọi workspace
npm test                 # vitest
npm run check            # typecheck + test
npm run db:generate      # sinh migration sau khi sửa apps/server/src/db/schema
npm run hash-password    # tạo WEB_PASSWORD_HASH cho .env
npm run discord:register # đăng ký slash command lên Discord
npm run build && npm start   # chạy production (server phục vụ luôn web)
```

## Quy ước bắt buộc (tóm tắt, chi tiết xem ARCHITECTURE.md)

- Logic nghiệp vụ chỉ nằm trong `apps/server/src/modules/<feature>/<feature>.service.ts`. Route HTTP và lệnh Discord chỉ là lớp vỏ mỏng gọi service.
- Schema zod cho input + kiểu response đặt ở `packages/shared/src/schemas/`, dùng chung cho server và web.
- Mọi `/api/*` yêu cầu đăng nhập; endpoint công khai phải khai báo trong `PUBLIC_API_PATHS`.
- Thời gian: DB lưu epoch ms UTC, API trả ISO string, tính toán theo `APP_TIMEZONE`.
- Gửi thông báo cho chủ sở hữu chỉ qua `ctx.notifier`, không gọi Discord trực tiếp từ service/job.
- Import nội bộ không có đuôi file (moduleResolution `Bundler`, chạy bằng `tsx`).
- Dùng `import type` cho import chỉ có kiểu (bật `verbatimModuleSyntax`).
- Không commit `.env`, `data/`, `package-lock.json` (agent của bot-panel xoá lockfile trước mỗi lần cài, xem `docs/DEPLOY.md`).

## Lưu ý môi trường (Windows 11, Node 24, npm 11)

- Server dev chạy bằng `node --watch --import tsx` (KHÔNG dùng `tsx watch`, vì nó bị treo khi chạy dưới `concurrently` trên Windows).
- Khi tự chạy server nền để thử: dừng bằng `taskkill /T /F /PID <pid>` theo đúng PID mình đã khởi động (dừng shell bọc ngoài không giết tiến trình node con, nên nó vẫn giữ port/file DB).
- Thử nghiệm thì dùng port khác 3000/5173 và DB tạm (`DATABASE_PATH`) để không đụng dữ liệu thật trong `data/`.
- npm 11 cảnh báo "install-scripts not covered by allowScripts" (esbuild): vô hại, mọi thứ vẫn chạy.
- **Không dùng `loadEnv()` của Vite để đọc `.env` gốc**: nó tự gán `VITE_USER_NODE_ENV` từ `NODE_ENV` trong file, khiến `vite build` ra React bản development. Cần biến nào thì đọc bằng `util.parseEnv` (xem `apps/web/vite.config.ts`).
- Import đường dẫn tuyệt đối trong script ESM trên Windows phải dùng `file:///E:/...`.
- Server production đọc `apps/web/dist/index.html` lúc khởi động: sau `npm run build` phải khởi động lại server.
- Production chạy trên VPS qua bot-panel (pm2 + nginx), xem [docs/DEPLOY.md](docs/DEPLOY.md). `npm start` = `node --import tsx …` nên `tsx` phải nằm trong `dependencies` của server, không chuyển về devDependencies. Sao lưu/khôi phục theo cơ chế của `template-discord-bot` (webhook `WEBHOOK_BACKUP`, thư mục `restore/`): `restoreFromDir` phải chạy ở đầu `index.ts`, trước `loadEnvFile()` và `openDatabase`. Thử nghiệm không đặt `WEBHOOK_BACKUP` thật; test dùng `test/fake-discord.ts`.
- Bảng ảo FTS5 `notes_fts` không có trong schema Drizzle (migration tự viết `0003_notes_fts.sql`); đọc/ghi bằng `sql` thô, chỉ qua `notes.service`.

## Phiên bản thư viện đáng chú ý (đã kiểm tra khi dựng khung)

TypeScript 7, Hono 5, React Router 8 (dùng API khai báo: `BrowserRouter/Routes/Route` import từ `react-router`), Vite 8, Vitest 5, Zod 4, discord.js 14.28 (dùng `Events.ClientReady`, `MessageFlags.Ephemeral` thay cho `ephemeral: true`), croner 11 (`new Cron(pattern, options, fn)`), Drizzle 0.45 + better-sqlite3 13, Luxon 3 (chỉ ở server), FullCalendar **6.1** (cố ý không dùng v7: v7 là bản viết lại headless dùng Temporal).
