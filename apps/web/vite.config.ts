import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const ROOT_ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

/**
 * PORT của server (để proxy /api đúng chỗ), đọc từ file .env ở thư mục gốc.
 *
 * KHÔNG dùng `loadEnv()` của Vite cho file này: nó tự gán VITE_USER_NODE_ENV từ NODE_ENV
 * trong .env (bất kể prefix), khiến `vite build` đóng gói React bản development.
 * `parseEnv` chỉ đọc nội dung, không đụng vào process.env.
 */
function serverPort(): string {
  if (process.env.PORT) return process.env.PORT;
  if (!existsSync(ROOT_ENV_FILE)) return '3000';
  return parseEnv(readFileSync(ROOT_ENV_FILE, 'utf8')).PORT || '3000';
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: `http://127.0.0.1:${serverPort()}` },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
