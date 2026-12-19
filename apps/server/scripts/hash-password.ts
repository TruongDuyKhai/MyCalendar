/**
 * Tạo WEB_PASSWORD_HASH cho file .env.
 *   npm run hash-password              (nhập mật khẩu khi được hỏi)
 *   npm run hash-password -- <mật khẩu> (lưu ý: sẽ nằm trong lịch sử terminal)
 */
import { createInterface } from 'node:readline/promises';
import { hashPassword } from '../src/lib/password';

const MIN_LENGTH = 8;

async function main() {
  let password = process.argv[2];
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question('Nhập mật khẩu web mới: ');
    rl.close();
  }
  if (!password || password.length < MIN_LENGTH) {
    console.error(`❌ Mật khẩu cần ít nhất ${MIN_LENGTH} ký tự.`);
    process.exit(1);
  }
  const hash = await hashPassword(password);
  console.log('\nThêm (hoặc thay) dòng sau trong file .env rồi khởi động lại server:\n');
  console.log(`WEB_PASSWORD_HASH=${hash}\n`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
