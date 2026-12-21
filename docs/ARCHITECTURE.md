# MyCelendar — Kiến trúc kỹ thuật

## 1. Tổng quan

```
                 ┌──────────────────────── apps/server (1 tiến trình Node.js) ─────────────────────────┐
                 │                                                                                      │
 Trình duyệt ───►│  HTTP (Hono)  ──┐                                                                    │
 (apps/web)      │  /api/*         │                                                                    │
                 │                 ├──►  services (logic nghiệp vụ)  ──►  repo/Drizzle  ──►  SQLite     │
 Discord   ◄────►│  Discord bot ───┤          ▲                                          (data/*.db)  │
 (DM, lệnh)      │                 │          │                                                         │
                 │  Scheduler ─────┘          │ notifier.sendToOwner()  ──► Discord DM / console         │
                 │  (croner, theo múi giờ)    │                                                         │
                 └──────────────────────────────────────────────────────────────────────────────────────┘
        packages/shared: schema zod + kiểu dữ liệu API, dùng chung cho server và web
```

**Vì sao một tiến trình?** Hệ thống chỉ có một người dùng. Gộp API + bot + scheduler vào một tiến trình nghĩa là chỉ một thứ cần chạy 24/7, dùng chung một kết nối DB và không cần cơ chế giao tiếp giữa các tiến trình. Code vẫn tách module rõ ràng: bot tắt được bằng cách bỏ trống `DISCORD_TOKEN`, và sau này có thể tách ra tiến trình riêng nếu cần.

## 2. Công nghệ

| Lớp       | Lựa chọn                                                           | Lý do                                             |
| --------- | ------------------------------------------------------------------ | ------------------------------------------------- |
| Runtime   | Node.js 24, ESM, TypeScript 7 (strict)                             | LTS hiện tại; type chặt để bắt lỗi trước khi chạy |
| Chạy TS   | `tsx` (dev: `node --watch --import tsx`, prod: `tsx`)              | Không cần bước build cho server, ít điểm hỏng     |
| Monorepo  | npm workspaces                                                     | Có sẵn, không thêm công cụ                        |
| HTTP      | Hono 5 + `@hono/node-server`                                       | Nhẹ, API Web chuẩn, type tốt                      |
| Validate  | Zod 4 (schema đặt ở `packages/shared`)                             | Một schema dùng cho cả server lẫn form web        |
| DB        | SQLite (`better-sqlite3`) + Drizzle ORM + drizzle-kit              | 1 file, không cần server DB, migration có version |
| Discord   | discord.js 14                                                      | Thư viện chuẩn, slash command + nút bấm           |
| Lập lịch  | croner 11                                                          | Cron có hỗ trợ múi giờ, chống chạy chồng          |
| Thời gian | Luxon 3 (server)                                                   | Tính theo múi giờ IANA, kiểm tra ngày hợp lệ      |
| Lịch web  | FullCalendar 6 (react, daygrid, timegrid, list, interaction)       | Đủ view tháng/tuần/ngày/danh sách + kéo thả       |
| Log       | pino (+ pino-pretty khi dev)                                       | Log có cấu trúc, nhanh                            |
| Web       | React 19, Vite 8, Tailwind CSS 4, TanStack Query 5, React Router 8 | Phổ biến, dev nhanh, cache dữ liệu API sẵn        |
| Test      | Vitest 5                                                           | Nhanh, cùng hệ sinh thái Vite                     |

## 3. Cấu trúc thư mục

```
MyCelendar/
├─ CLAUDE.md                  # Luật project + quy ước cho AI/dev (ĐỌC TRƯỚC)
├─ README.md                  # Cách cài đặt & chạy
├─ .env.example               # Mẫu cấu hình (copy thành .env)
├─ data/                      # File SQLite + backup-index.json (gitignore)
├─ restore/                   # Đặt file backup vào đây để khôi phục lúc khởi động (gitignore)
├─ docs/                      # PLAN, ARCHITECTURE, CHANGELOG, DEPLOY (triển khai lên panel)
├─ packages/shared/src/
│  ├─ index.ts                # Re-export toàn bộ
│  ├─ constants.ts            # Hằng số dùng chung
│  ├─ wall-date.ts            # Lịch dương thuần (số ngày Julius, thứ, cộng ngày) cho chuỗi 'YYYY-MM-DD'
│  ├─ lunar.ts, holidays.ts   # Âm lịch Việt Nam (dương ↔ âm, Can Chi) + ngày lễ
│  ├─ nl/                     # Hiểu câu tiếng Việt (nhập nhanh) + chuyển thành sự kiện / việc
│  └─ schemas/<feature>.ts    # Schema zod input + kiểu response; recurrence.ts = quy tắc lặp + bung lần diễn ra
├─ apps/server/
│  ├─ drizzle/                # Migration SQL sinh tự động (commit vào git)
│  ├─ scripts/                # CLI: hash-password, register-commands
│  └─ src/
│     ├─ index.ts             # Khởi động + tắt êm (graceful shutdown)
│     ├─ context.ts           # AppContext: env, logger, db, services, notifier
│     ├─ config/              # paths.ts, env.ts (validate .env bằng zod)
│     ├─ lib/                 # Tiện ích thuần: logger, errors, password, time (Luxon), vn-datetime (đọc ngày/giờ tiếng Việt), text
│     ├─ db/                  # client.ts (kết nối + migrate), schema/<table>.ts
│     ├─ modules/<feature>/   # MỖI TÍNH NĂNG MỘT THƯ MỤC (xem mục 4)
│     ├─ http/                # app.ts (ghép route), middleware/, static.ts
│     ├─ discord/             # bot.ts, commands/<name>.ts, components/ (nút bấm), event-format.ts
│     ├─ scheduler/           # scheduler.ts, jobs/<name>.ts
│     └─ notifier/            # Interface gửi thông báo (Discord DM / console)
└─ apps/web/src/
   ├─ main.tsx, App.tsx       # Router + providers
   ├─ lib/api.ts              # Client gọi API (fetch + xử lý lỗi thống nhất)
   ├─ lib/wallTime.ts         # Giờ wall (không phụ thuộc múi giờ trình duyệt)
   ├─ lib/eventDraft.ts       # Form sự kiện ↔ payload API, kéo thả → payload (hàm thuần, có test)
   ├─ lib/noteDraft.ts, taskDraft.ts # Form ghi chú / việc ↔ dữ liệu API (hàm thuần, có test)
   ├─ lib/habitGrid.ts        # Bảng lịch sử 12 tuần + tỉ lệ hoàn thành của thói quen (hàm thuần, có test)
   ├─ lib/weatherView.ts      # Nhãn giờ / ngày, thanh nhiệt độ cho thẻ thời tiết (hàm thuần, có test)
   ├─ lib/calendarLayers.ts   # Lớp trên trang Lịch: sự kiện, ngày lễ, việc, nhãn âm lịch (hàm thuần, có test)
   ├─ hooks/                  # React Query hooks theo tính năng
   ├─ components/             # Layout, UI dùng chung
   └─ pages/                  # Mỗi trang một file
```

## 4. Mẫu module tính năng (quan trọng nhất)

Mỗi tính năng (events, notes, tasks…) đi theo đúng một khuôn:

```
packages/shared/src/schemas/<feature>.ts   # zod input schema + kiểu response
apps/server/src/db/schema/<feature>.ts     # Bảng Drizzle
apps/server/src/modules/<feature>/
  ├─ <feature>.service.ts                  # Logic nghiệp vụ, nhận deps qua tham số, KHÔNG biết HTTP/Discord
  ├─ <feature>.service.test.ts             # Test logic
  └─ <feature>.routes.ts                   # Lớp vỏ HTTP: parse input → gọi service → trả JSON
apps/server/src/discord/commands/<feature>.ts   # Lớp vỏ Discord: parse option → gọi service → trả lời
apps/web/src/hooks/use<Feature>.ts + pages/<Feature>Page.tsx
```

Quy tắc:

- **Service là nguồn sự thật.** Web và Discord không truy vấn DB trực tiếp, chỉ gọi service. Nhờ vậy mọi luật nghiệp vụ (validate, quyền, side-effect) chỉ viết một lần.
- Service được tạo bằng factory `createXService(deps)` và đăng ký trong `context.ts` → `createServices()`.
- Route HTTP và lệnh Discord phải mỏng, không chứa logic nghiệp vụ.
- Bảng mới: thêm file trong `db/schema/`, export trong `db/schema/index.ts`, chạy `npm run db:generate` để sinh migration, commit cả file SQL. Migration tự chạy khi server khởi động.
- Thứ Drizzle không khai báo được (ví dụ bảng ảo FTS5): tạo migration rỗng bằng `npx drizzle-kit generate --custom --name <tên>` (trong `apps/server`) rồi tự viết SQL. **Không sửa migration đã áp dụng**, cần đổi thì thêm migration mới.

## 5. Quy ước

### Thời gian

- DB lưu thời điểm dạng **epoch milliseconds (UTC)** (`integer(..., { mode: 'timestamp_ms' })`).
- API trả thời điểm dạng **chuỗi ISO 8601** (UTC).
- Múi giờ người dùng: `APP_TIMEZONE` (mặc định `Asia/Ho_Chi_Minh`). Mọi phép tính "hôm nay", "7h sáng" đều dùng múi giờ này, không dùng múi giờ của máy chủ.
- **API sự kiện dùng "giờ wall"** (giờ địa phương theo `APP_TIMEZONE`, không kèm offset): sự kiện có giờ `'YYYY-MM-DDTHH:mm'` (end không tính), sự kiện cả ngày `'YYYY-MM-DD'` (end = **ngày cuối, có tính**). Server làm mọi phép đổi múi giờ; web và Discord không phải biết offset. DTO trả kèm `startAt`/`endAt` ISO UTC để tham khảo.
- Sự kiện cả ngày lưu `start_at` = 00:00 ngày đầu, `end_at` = 00:00 ngày **sau** ngày cuối (theo `APP_TIMEZONE`), nên truy vấn "giao với khoảng" dùng chung một công thức cho cả hai loại.
- Web chạy FullCalendar với `timeZone: 'UTC'` và nạp thẳng chuỗi wall, kèm option `now` = giờ hiện tại theo `APP_TIMEZONE`. Nhờ vậy lịch luôn hiển thị đúng giờ của `APP_TIMEZONE` bất kể máy đặt múi giờ nào (xem `apps/web/src/lib/wallTime.ts`).

### API

- Tiền tố `/api`. Thành công: trả JSON dữ liệu trực tiếp. Lỗi: `{ "error": { "code": "SNAKE_CASE", "message": "…", "details"?: … } }` kèm HTTP status phù hợp.
- **Bảo mật mặc định:** middleware xác thực áp dụng cho toàn bộ `/api/*`. Endpoint công khai phải được khai báo rõ trong `PUBLIC_API_PATHS` (`http/middleware/auth.ts`).
- Ngoại lệ duy nhất nằm ngoài `/api`: link đăng ký lịch `GET /ics/<token>.ics` (ứng dụng lịch không gửi được cookie). Token bí mật trong đường dẫn thay cho đăng nhập; route được gắn trước phần phục vụ web (`http/app.ts`).
- Input được validate bằng schema zod từ `@mc/shared` qua helper `parseBody` / `parseQuery`.

### Lỗi

- Ném `AppError(status, code, message)` (hoặc các helper `notFound()`, `badRequest()`…) từ service. Lớp HTTP chuyển thành JSON, lớp Discord chuyển thành tin nhắn ẩn (ephemeral).

### Đặt tên

- File: `kebab-case.ts`; React component: `PascalCase.tsx`.
- Cột DB: `snake_case`; field TypeScript: `camelCase` (Drizzle tự ánh xạ).
- ID: số nguyên tự tăng (ngắn, dễ gõ trong lệnh Discord, ví dụ `/note delete 12`).

## 6. Bảo mật (1 người dùng)

- **Web:** mật khẩu được hash bằng scrypt (`WEB_PASSWORD_HASH` trong `.env`, tạo bằng `npm run hash-password`). Đăng nhập thành công thì tạo token ngẫu nhiên 32 byte. DB chỉ lưu SHA-256 của token, cookie `mc_session` là `httpOnly` + `SameSite=Lax`. Có giới hạn số lần sai mật khẩu.
- **Discord:** mọi tương tác từ người không phải `DISCORD_OWNER_ID` đều bị từ chối. Bot không cần quyền đặc biệt (privileged intent): DM gửi cho bot vẫn đọc được nội dung.
- **Mạng:** server mặc định chỉ lắng nghe `127.0.0.1`. Trên VPS, nginx của bot-panel nhận HTTPS (certbot) rồi chuyển vào `127.0.0.1:PORT`; đặt `COOKIE_SECURE=true` (xem `docs/DEPLOY.md`).
- **Link lịch .ics:** token 32 byte ngẫu nhiên, lưu ở khoá `internal:icsFeed` của bảng `settings` (không trả qua API cài đặt), so sánh hằng thời gian; đổi link thì link cũ hết hiệu lực.

## 7. Dữ liệu (hiện tại và dự kiến)

| Bảng                                      | Phase | Mô tả                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions`                                | 0 ✅  | Phiên đăng nhập web (token_hash, expires_at, user_agent)                                                                                                                                                                                                                                            |
| `events`                                  | 1 ✅  | Sự kiện: title, description, location, color, all_day, start_at, end_at, reminder_offsets (JSON), source. Xoá hẳn. Phase 4: `recurrence` (JSON, NULL = không lặp), `exdates` (JSON, các ngày bị bỏ). Phase 6: `ics_uid` (UID khi nhập từ .ics, UNIQUE), nguồn `ics`. Phase 7: `countdown` (boolean) |
| `reminder_deliveries`                     | 1 ✅  | Nhật ký gửi: (event_id, offset_minutes, occurrence_start) UNIQUE = khoá chống trùng; fire_at, status, attempts                                                                                                                                                                                      |
| `notes`, `tags`, `note_tags`, `notes_fts` | 2 ✅  | Ghi chú markdown (pinned, inbox, event_id → events ON DELETE SET NULL, source) + tag dùng chung + chỉ mục FTS5                                                                                                                                                                                      |
| `tasks`                                   | 3 ✅  | Việc cần làm: priority, due_at + due_has_time, remind_at, remind_sent_at, remind_attempts, completed_at, source. Phase 4: `recurrence` (JSON)                                                                                                                                                       |
| `settings`                                | 3 ✅  | Cài đặt theo nhóm (`morningDigest`, `eveningDigest`, `weeklyDigest` (Phase 7), `dmCapture` (0.8.1), `weather` (0.8.2 thêm `dashboard`)): value JSON, updated_at. Khoá `internal:*` là dữ liệu nội bộ (token link .ics), không trả qua API                                                           |
| `digest_deliveries`                       | 3 ✅  | Nhật ký gửi bản tin: (kind, date) UNIQUE = mỗi bản tin mỗi ngày gửi đúng 1 lần; status, attempts, last_error. kind: `morning`, `evening`, `weekly` (Phase 7)                                                                                                                                        |
| `habits`, `habit_checkins`                | 7 ✅  | Thói quen: name, emoji, weekdays (JSON 1–7), start_date, archived_at. Check-in: (habit_id, date) UNIQUE, habit_id → habits ON DELETE CASCADE                                                                                                                                                        |

### Thiết kế bộ máy nhắc lịch (Phase 1, đã triển khai)

Mốc nhắc của một sự kiện được lưu ngay trong cột `events.reminder_offsets` (mảng số phút nhắc trước, tối đa 5). Không có bảng quy tắc riêng: mốc nhắc luôn đi cùng sự kiện, sửa sự kiện là thay cả mảng.

- **Mốc tính nhắc (anchor):** giờ bắt đầu với sự kiện có giờ; **08:00** ngày đầu tiên với sự kiện cả ngày (`ALL_DAY_REMINDER_ANCHOR_MINUTES`). `fireAt = anchor − offset`.
- **Một mốc được gửi khi** (hàm thuần `computeDueReminders` trong `modules/reminders/reminder-engine.ts`):
  1. `fireAt ≤ now` (đã đến giờ);
  2. `fireAt ≥ now − 6h` (gửi bù tối đa 6 giờ, không spam khi server tắt lâu);
  3. `fireAt ≥ event.updated_at` (mốc đã qua lúc lưu sự kiện thì không nhắc "hồi tố");
  4. chưa có dòng nào trong `reminder_deliveries` với khoá `(event_id, offset_minutes, occurrence_start)`.
- **Job `reminder-dispatcher` (mỗi phút)**, trong `reminders.service.ts → dispatchDue()`:
  1. Nếu `notifier.isReady()` là false (bot đang kết nối) thì bỏ qua lượt, không đánh dấu gì.
  2. **Gửi lại** các mốc từ lượt trước: `snoozed` đã tới giờ hoãn; `failed` còn lượt (tối đa 3 lần); kẹt ở `sending` quá 2 phút (tiến trình chết giữa chừng). Mốc lỗi mà sự kiện đã bị dời giờ thì đóng lại (`done`).
  3. **Mốc mới:** **chèn dòng `sending` trước** (`INSERT … ON CONFLICT DO NOTHING RETURNING`; UNIQUE chặn trùng), rồi mới gửi, sau đó cập nhật `sent`/`failed`.
- **Sửa sự kiện:** chỉ đổi tiêu đề/ghi chú thì khoá không đổi, nên không nhắc lại. Dời giờ thì `occurrence_start` đổi, thành khoá mới, nên nhắc theo giờ mới.
- **Nút trên tin nhắc** (`customId`: `rem:snooze:<deliveryId>:<phút>`, `rem:done:<deliveryId>`): Hoãn đặt `status=snoozed, fire_at=now+N`; "Đã biết" đặt `status=done`. Bộ xử lý ở `discord/components/`, cũng chỉ cho chủ sở hữu bấm.
- Không giữ timer trong bộ nhớ: khởi động lại là tự gửi bù, và khoá UNIQUE đảm bảo mỗi mốc chỉ gửi một lần. Sự kiện lặp (Phase 4) dùng đúng cơ chế này: mỗi lần diễn ra là một `ReminderSource` với `occurrenceStart` riêng.

### Thiết kế ghi chú (Phase 2, đã triển khai)

- **Hộp thư (`notes.inbox`)**: nơi chứa ghi chú lưu nhanh (DM gửi bot). Trên web bấm "Đã xử lý" để chuyển ra khỏi Hộp thư.
- **Tag**: bảng `tags` (tên chữ thường, NFC, duy nhất) + `note_tags`. Đặt lại tag của ghi chú thì dọn luôn tag không còn ghi chú nào.
- **Tìm kiếm**: `notes_fts` là bảng ảo FTS5 (rowid = `notes.id`), **do `notes.service` ghi** trong cùng transaction với thao tác ghi chú, không dùng trigger. Nội dung ghi vào chỉ mục đã qua `foldVi` (chữ thường, bỏ dấu, đ → d) vì bộ tách từ `unicode61` không gập "đ". Câu tìm được tách và gập dấu (`searchTerms`), các từ nối bằng AND, chỉ từ cuối khớp tiền tố, xếp hạng `bm25(notes_fts, 10, 1, 5)` (tiêu đề > tag > nội dung). Tìm ra tối đa 1000 id theo hạng, lọc tiếp bằng SQL thường, phân trang trong JS. Khởi động mà số dòng chỉ mục lệch với `notes` thì tự dựng lại.
- **`updatedAt`** chỉ đổi khi tiêu đề, nội dung, tag hoặc sự kiện gắn đổi.
- **Web tự lưu** (`components/NoteEditor.tsx`): mọi lần lưu xếp hàng tuần tự trên một promise, PATCH chỉ gửi trường đổi (`lib/noteDraft.ts → draftChanges`), rời trình soạn thì lưu nốt. Ghi chú mới đổi URL `?id=new` → `?id=<id>` nhưng giữ nguyên khoá React của trình soạn (xem `aliasRef` trong `NotesPage.tsx`) để không dựng lại khi đang gõ.
- **Discord**: tin DM (không phải lệnh) của chủ sở hữu → `notes.quickCapture` (`discord/capture.ts`), trả lời kèm nút `note:del:<id>` (Hoàn tác). Bot cần intent `DirectMessages` + `Partials.Channel`, không cần intent đặc quyền Message Content (nội dung DM gửi bot luôn đọc được).

### Thiết kế việc cần làm & bản tin (Phase 3, đã triển khai)

- **Hạn (`due`)**: chuỗi wall `YYYY-MM-DD` (hạn trong ngày) hoặc `YYYY-MM-DDTHH:mm`. DB lưu `due_at` (epoch ms; hạn trong ngày = 00:00 ngày đó theo `APP_TIMEZONE`) + cờ `due_has_time`. Phân nhóm bằng hàm thuần `taskBucket` (shared): Quá hạn (hạn có giờ đã qua, hoặc hạn ngày trước hôm nay) / Hôm nay / Sắp tới / Chưa có hạn / Đã xong. Thứ tự: hạn tăng dần, không hạn xếp cuối, cùng ngày thì hạn cả ngày trước, rồi ưu tiên cao → thấp.
- **Nhắc việc (`remindAt`)**: một giờ tuyệt đối, độc lập với hạn (web gợi ý "Đúng hạn / Trước 15 phút…", `/task add nhac:<phút>` tính từ hạn; hạn không giờ thì tính từ 08:00).
  - `remind_sent_at` khác NULL nghĩa là đã gửi / đang gửi, **hoặc** giờ nhắc đã qua lúc đặt (không nhắc "hồi tố"). Đổi giờ nhắc thì đặt lại cờ và số lần thử.
  - Job `task-reminders` (mỗi phút) → `tasks.dispatchReminders`: nhận việc bằng UPDATE có điều kiện (`remind_sent_at IS NULL`) **trước** khi gửi, nên tiến trình chết giữa chừng thì không gửi trùng (chấp nhận mất 1 tin hơn là gửi 2 lần). Gửi lỗi thì trả cờ về NULL, tăng `remind_attempts`, bỏ sau 3 lần. Gửi bù tối đa 6 giờ.
  - Nút trên tin nhắc: `task:done:<id>`, `task:snooze:<id>:<phút>` (Hoãn 1 giờ / Nhắc lại ngày mai: đặt `remindAt` mới, làm tròn lên phút).
- **Chuyển ghi chú → việc** (`tasks.createFromNote`, `POST /api/tasks/from-note/:noteId`): trong một transaction, tạo việc (tên = tiêu đề ghi chú hoặc dòng đầu, ghi chú = phần còn lại; web cho sửa trước khi lưu) rồi xoá ghi chú. Ghi chú → sự kiện chỉ có trên web: tạo sự kiện rồi gắn ghi chú vào sự kiện, chuyển khỏi Hộp thư.
- **Cài đặt** (`settings.service`): mỗi nhóm một dòng JSON, validate bằng schema trong `packages/shared/src/schemas/settings.ts`; giá trị hỏng trong DB thì dùng mặc định. `updated_at` chỉ đổi khi giá trị thật sự đổi.
- **Bản tin** (`modules/digest`): nội dung là hàm thuần (`digest-message.ts`), thời tiết lấy từ Open-Meteo (`modules/weather/weather-client.ts` → `forecast`: timeout 5 giây, cache 30 phút, lỗi thì bỏ dòng thời tiết chứ không bỏ bản tin).
  - Job `daily-digest` chạy **mỗi phút** (giờ gửi đổi được trên web nên không đặt cron cố định) → `digest.dispatchDue`. Gửi khi: đang bật, `giờ hẹn ≤ now ≤ giờ hẹn + 3h`, và `giờ hẹn ≥ updated_at` của nhóm cài đặt (vừa bật hoặc đổi giờ sang mốc đã qua thì không gửi bù ngay).
  - Khoá UNIQUE `(kind, date)` trong `digest_deliveries` đảm bảo mỗi bản tin mỗi ngày gửi đúng một lần; lỗi thì thử lại (tối đa 3 lần), kẹt ở `sending` quá 2 phút thì nhận lại.
  - Kèm tối đa 10 nút "✓ #id tên việc" để đánh dấu xong ngay trên Discord. Xem trước / gửi thử (`/api/digest/preview`, `/api/digest/send`, `/digest`) không ghi nhật ký gửi.

### Thiết kế lặp lại & âm lịch (Phase 4, đã triển khai)

- **Quy tắc lặp** (`packages/shared/src/schemas/recurrence.ts`): JSON có cấu trúc `{ freq, interval, byWeekday?, monthlyBy?: 'weekday', calendar?: 'lunar', until? | count? }`, không dùng RRULE vì RRULE không lặp được theo âm lịch. Schema chuẩn hoá (bỏ trường không hợp với `freq`, `until` thắng `count`), âm lịch chỉ cho hằng tháng / hằng năm.
  - Các lần diễn ra tính theo **ngày** của lần đầu; giờ và thời lượng giữ nguyên (cả ngày thì giữ số ngày). Tháng không có ngày 31 thì lấy ngày cuối tháng; 29/2 thì 28/2 năm thường; "thứ X tuần thứ 5" = tuần cuối.
  - Âm lịch hằng năm bỏ qua tháng nhuận; hằng tháng tính cả tháng nhuận; ngày 30 của tháng thiếu thì lùi về 29.
  - `count` tính cả các lần đã bỏ (`exdates`). Hàm thuần: `occurrenceDates`, `nextOccurrenceDate`, `isOccurrenceDate`, `describeRecurrence` (mô tả tiếng Việt).
- **Sự kiện lặp** (`modules/events/occurrences.ts`): một dòng `events` cho cả chuỗi; truy vấn theo khoảng ngày thì bung các lần (`expandEvent`). API trả mỗi lần là một `EventDto` với `start/end` của lần đó, `occurrenceDate`, `series` (giờ của lần đầu). Trên web khoá FullCalendar là `<id>:<ngày>`.
  - Sửa / xoá một lần: `PUT|DELETE /api/events/:id?occurrence=YYYY-MM-DD&scope=this|following|all`. **this**: thêm ngày vào `exdates` (sửa thì tạo sự kiện riêng không lặp). **following**: cắt chuỗi cũ tới hôm trước (`until`, bỏ `count`) rồi tạo chuỗi mới từ lần đó (nếu là lần đầu thì sửa / xoá cả chuỗi). **all**: sửa cả chuỗi; web dời payload về ngày đầu chuỗi đúng bằng khoảng cách giữa lần đang sửa và lần đầu (`toSeriesPayload`). Đổi quy tắc thì xoá `exdates`.
  - Nhắc lịch: `reminders.service` bung các lần trong cửa sổ [now − 6h − 1 ngày, now + mốc nhắc lớn nhất + 1 ngày]; khoá `(event_id, offset_minutes, occurrence_start)` vốn có sẵn nên mỗi lần nhắc đúng một lần. Gửi lại tin lỗi thì kiểm tra lần đó còn tồn tại (`isEventOccurrence`).
- **Việc lặp**: cần có hạn. Đánh dấu xong (PATCH `done`, `/task done`, nút Discord) thì trong cùng transaction tạo việc mới ở lần kế tiếp **sau max(hạn, hôm nay)** (quá hạn nhiều kỳ thì nhảy tới kỳ sắp tới), giờ nhắc dời cùng khoảng cách với hạn; quy tắc chuyển sang việc mới (`count` là số lần còn lại, giảm 1), việc cũ thành không lặp nên mở lại rồi xong lần nữa không sinh trùng.
- **Âm lịch** (`packages/shared/src/lunar.ts`): thuật toán Hồ Ngọc Đức với múi giờ +7 (khác lịch Trung Quốc vài năm, vd Tết 2030 là 2/2). Ngày lễ (`holidays.ts`): danh sách dương + âm cố định, Giao thừa = ngày cuối tháng Chạp; `dayOff` đánh dấu ngày nghỉ.

### Thiết kế nhập tự nhiên tiếng Việt (Phase 5, đã triển khai)

- **Bộ hiểu câu** (`packages/shared/src/nl/quick-parse.ts`): hàm thuần `parseQuick(câu, { now, kind? })`, "bây giờ" truyền vào là giờ địa phương theo `APP_TIMEZONE`, nên web (xem trước) và server (tạo thật) ra cùng kết quả.
  - Áp lần lượt các luật regex lên bản chữ thường (cùng độ dài với câu gốc). Cụm nào khớp thì bị thay bằng `\0` để luật sau không khớp lại, và được ghi vào `spans` (để web tô màu). Phần chữ còn lại, bỏ từ nối ở hai đầu, là tiêu đề.
  - Thứ tự luật: loại → nhắc → lặp (+ số lần / đến ngày) → cờ âm lịch → khoảng ngày → khoảng giờ → tương đối ("nữa") → thời lượng → ngày → giờ → buổi đứng riêng → hạn chót → địa điểm (chỉ với sự kiện).
  - Từ khoá nhận cả dạng có dấu lẫn không dấu (`alt()`), trừ các từ dễ nhầm khi bỏ dấu (tôi / tối, sang / sáng, đem / đêm, một / mốt): dạng không dấu chỉ được hiểu khi đứng sát một mốc thời gian.
  - Không ném lỗi: phần không hiểu nằm lại trong tiêu đề, điều cần lưu ý nằm trong `warnings`.
  - Thêm luật mới: viết regex + hàm `rule…`, gọi đúng chỗ trong `parseQuick`, thêm case vào `quick-parse.test.ts`.
- **Chuyển thành dữ liệu tạo** (`nl/quick-payload.ts`): `quickEventPayload` → `EventPayload`, `quickTaskInput` → `TaskInput`; trả `{ ok, value | error }`. Web dùng để biết trước "chưa tạo được vì…". Server dùng rồi để `events.service` / `tasks.service` kiểm tra lại bằng schema như mọi đường tạo khác.
- **Server** (`modules/quick/quick.service.ts`): `create` (API `POST /api/quick`, `/nhac`), `createFromNote` (nút ⏰ trong DM: dùng giờ tạo ghi chú làm "bây giờ", tạo + xoá ghi chú trong một transaction), `preview`, `undo`. Lệnh Discord và route chỉ gọi service.
- `lib/vn-datetime.ts` (ô ngày của lệnh Discord) rơi về `parseDatePhrase` khi cách đọc cũ không hiểu.

### Thiết kế sao lưu & lịch ICS (Phase 6, đã triển khai)

Sao lưu / khôi phục theo đúng cơ chế và định dạng của `template-discord-bot` (`BACKUP.md`) để bot-panel và các bot khác xử lý giống nhau (v0.7.1 thay cho bản lưu file cục bộ của v0.7.0).

- **Định dạng** (`modules/backup/archive.ts`, thuần, không I/O): `VACUUM INTO` → SHA-256 của database chưa nén (8 hex đầu = `hash8`) → gzip mức 6 → cắt mảnh 9 MiB, tối đa 9 mảnh. Tên `<UTC YYYYMMDD-HHmm>__<hash8>__env.txt` và `…__<NNN>-of-<TTT>.gz`. `groupNames` gom file theo khoá, `assembleGroup` ghép + giải nén + so checksum.
- **Sao lưu** (`modules/backup/backup.service.ts`): mỗi `BACKUP_INTERVAL_HOURS` giờ (chuỗi `setTimeout`, lần đầu sau 60 giây, `unref`), độc lập với bot Discord. Mỗi lượt một POST multipart vào `WEBHOOK_BACKUP?wait=true`: `env.txt` (chính `.env`) + các mảnh. Không bao giờ ném lỗi ra ngoài: lỗi chỉ ghi log và vào `lastRun`. Hai lượt trùng nhau dùng chung một lần chạy. `data/backup-index.json` giữ 100 bản gần nhất (ngoài database, nên khôi phục không làm mất).
- **Khôi phục lúc khởi động** (`modules/backup/restore.ts` → `restoreFromDir`): dòng đầu của `index.ts`, **trước** `loadEnvFile()` và trước khi mở database, đồng bộ. Lấy bản mới nhất trong `restore/`. Thiếu mảnh / checksum sai / không phải database MyCelendar (`inspectDatabaseFile`: `integrity_check`, có `__drizzle_migrations` + `events`, migration không mới hơn code) → không đụng gì, file giữ nguyên. Đúng → database (+ `-wal`/`-shm`/`-journal`) thành `*.bak-<ts>`, `.env` thành `.env.bak-<ts>` (chỉ khi có `env.txt`), đặt bản mới vào chỗ, xoá file nguồn. Có danh sách các lần đổi tên để hoàn tác nếu lỗi giữa chừng. Kết quả (`RestoreResultDto`) đưa vào `backup.status().lastRestore`. Đường dẫn database: `DATABASE_PATH` của tiến trình → trong `env.txt` → trong `.env` hiện tại → mặc định.
- **Chuẩn bị khôi phục từ web** (`stage`): link (hoặc ID) tin nhắn → `GET /webhooks/{id}/{token}/messages/{id}` (chỉ đọc được tin do chính webhook đó gửi) → tải mảnh từ CDN → ghép + kiểm tra như trên trong `backup-tmp/` → xoá bản chờ cũ → ghi vào `restore/`. `env.txt` chỉ tải khi chọn `includeEnv` (mặc định không).
  - Khởi động lại từ web: `Runtime.restart` (`POST /api/system/restart`) chỉ bật khi có `pm_id` (đang chạy dưới pm2). Server tắt êm, pm2 bật lại.
  - Test: `test/fake-discord.ts` giả webhook (POST multipart, GET tin, CDN) qua `deps.fetch`.
- **ICS** (`modules/ics/`): `ics-format.ts` (đọc / ghi cú pháp), `ics-write.ts` (sự kiện → VEVENT), `ics-import.ts` (VEVENT → payload sự kiện), `ics.service.ts` (link đăng ký, xuất, nhập).
  - Xuất: sự kiện có giờ dùng `TZID=<APP_TIMEZONE>`, cả ngày dùng `VALUE=DATE`. Quy tắc lặp đổi sang RRULE (DTSTART dời về lần diễn ra đầu tiên thật). Lặp âm lịch không có RRULE nên được liệt kê từng lần, mỗi lần một UID riêng.
  - Nhập: mọi sự kiện đi qua `events.service` (`checkPayload` để xem trước, `createImported` để tạo), nên cùng luật kiểm tra với sự kiện tạo từ web. Chống trùng bằng `events.ics_uid`; lần sửa riêng (RECURRENCE-ID) có UID `<UID>#YYYYMMDD`.

### Thiết kế đếm ngược, thói quen, tổng kết tuần, AI (Phase 7, đã triển khai)

- **Đếm ngược** (`events.service.countdowns`): bung từng sự kiện có `countdown` từ hiện tại tới 400 ngày sau (không lặp thì lấy chính nó), lấy lần gần nhất; `daysLeft` = số ngày wall từ hôm nay tới ngày bắt đầu (đang diễn ra = 0).
- **Thói quen** (`modules/habits/`): ngày là chuỗi wall `YYYY-MM-DD` theo `APP_TIMEZONE`, không lưu giờ. `habit-streak.ts` duyệt từng ngày từ `start_date` tới hôm nay: ngày đã làm +1; ngày có lịch mà không làm (trừ hôm nay) về 0; ngày không có lịch bỏ qua. DTO gửi về web ngày đã làm trong 84 ngày gần nhất (`recent`) để vẽ bảng 12 tuần.
- **Nút check-in** `habit:done:<id>:<YYYY-MM-DD>`: mang theo ngày, nên bấm nút của tổng kết tối sau nửa đêm vẫn ghi cho ngày cũ (trong giới hạn bù 30 ngày).
- **Tổng kết tuần** (`digest.service` loại `weekly`): cùng bộ máy gửi với bản tin sáng / tối (giờ trong cài đặt, gửi bù 3 giờ, `digest_deliveries` chống trùng), thêm điều kiện `isoWeekday(hôm nay) = day`.
- **AI** (`modules/ai/`): `TextModel` là giao diện chung (`gemini.ts` là bản thật, test dùng bản giả qua `createTestContext({ aiModel })`). Chỉ `ai.service` dựng prompt và quyết định có gọi hay không; digest chỉ nhận lại đoạn văn hoặc null. Lỗi AI không bao giờ làm hỏng bản tin.

### Tin DM tự hiểu (0.8.1)

`discord/capture.ts` quyết định một tin DM là lịch / việc hay ghi chú. Phân tích câu dùng chung `quick.service` (cùng bộ đọc với `/nhac` và ô nhập nhanh trên web); quy tắc "đủ rõ để tự tạo" là hàm thuần `shouldAutoCreate`. Đổi ý bằng nút `quick:keep`: `quick.service.toNote` xoá lịch / việc và lưu nguyên văn (đọc từ tin gốc qua `fetchReference`) trong một transaction.

### Thời tiết trên web (0.8.2)

- **Nguồn:** Open-Meteo (`api.open-meteo.com/v1/forecast`), miễn phí cho mục đích phi thương mại (giới hạn 10.000 lượt / ngày), không cần key, dữ liệu CC BY 4.0 nên thẻ có dòng ghi nguồn. Chỉ gửi toạ độ, `timezone = APP_TIMEZONE`, nên giờ trả về đã là giờ wall.
- **`modules/weather/`:** `weather-client.ts` (I/O: `forecast` cho bản tin, `report` = `current` + `hourly` với `forecast_hours=24` + `daily` 7 ngày; hàm thuần `toWeatherReport` đọc phản hồi, giá trị thiếu thành null, bỏ giờ đã qua), `weather.service.ts` (cache), `weather.routes.ts` (`GET /api/weather`, cần đăng nhập). Bản tin vẫn dùng `forecast`, không đổi.
- **Cache trong `weather.service`:** một bản cho toạ độ đang chọn, giữ 10 phút (Open-Meteo đổi "hiện tại" mỗi 15 phút). Lỗi thì trả bản cũ kèm `stale: true` nếu chưa quá 6 giờ, không có thì 503 `SERVICE_UNAVAILABLE`; sau lỗi chờ 1 phút mới gọi lại. Nhiều tab hỏi cùng lúc dùng chung một request. Đổi tên địa điểm mà giữ toạ độ thì dùng lại dữ liệu.
- **Cài đặt `weather`:** `enabled` = dòng thời tiết trong bản tin, `dashboard` = thẻ trên Tổng quan (mặc định bật). Cùng một địa điểm. `dashboard: false` thì API trả `{ enabled: false, report: null }`, không gọi Open-Meteo.
- **Web:** `components/WeatherCard.tsx` + `hooks/useWeather.ts` (làm mới mỗi 10 phút và khi quay lại tab; lưu cài đặt thì lấy lại ngay). Mã WMO → biểu tượng / chữ là `describeWeather` trong `packages/shared/src/weather.ts`, dùng chung cho bản tin và web.

## 8. Notifier

`Notifier.sendToOwner({ text, actions? })` là cổng duy nhất để gửi thông báo cho chủ sở hữu. Khi bot bật thì dùng Discord DM (`actions` thành hàng nút bấm), khi tắt thì ghi ra console. `isReady()` cho biết kênh đã sẵn sàng chưa (bot đã kết nối). Sau này có thể thêm kênh khác (email, web push) mà không phải sửa scheduler hay service.

## 9. Chạy & triển khai

- Dev: `npm run dev` chạy server (port 3000, tự reload) và Vite (port 5173, proxy `/api` sang 3000).
- Prod: `npm run build` (build web) rồi `npm start` (`node --import tsx apps/server/src/index.ts`, một tiến trình; `tsx` là dependency chạy thật). Server phục vụ luôn `apps/web/dist` trên cùng port và đọc `index.html` lúc khởi động, nên build xong phải khởi động lại.
- Chạy 24/7: bot-panel (pm2 + nginx + certbot) trên VPS, từng bước trong [DEPLOY.md](DEPLOY.md). Migration tự chạy khi khởi động.
