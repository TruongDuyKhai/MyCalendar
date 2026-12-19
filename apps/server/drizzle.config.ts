import { defineConfig } from 'drizzle-kit';

// Chỉ dùng cho `npm run db:generate` (sinh file migration SQL vào ./drizzle).
// Migration được áp dụng tự động khi server khởi động (xem src/db/client.ts).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
});
