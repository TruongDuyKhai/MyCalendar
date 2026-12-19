import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password', () => {
  it('hash rồi verify đúng mật khẩu', async () => {
    const hash = await hashPassword('mat-khau-dung');
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(await verifyPassword('mat-khau-dung', hash)).toBe(true);
  });

  it('từ chối mật khẩu sai', async () => {
    const hash = await hashPassword('mat-khau-dung');
    expect(await verifyPassword('mat-khau-sai', hash)).toBe(false);
  });

  it('mỗi lần hash có salt khác nhau', async () => {
    expect(await hashPassword('abc12345')).not.toBe(await hashPassword('abc12345'));
  });

  it('trả false với chuỗi hash sai định dạng thay vì ném lỗi', async () => {
    expect(await verifyPassword('x', 'không-phải-hash')).toBe(false);
    expect(await verifyPassword('x', 'scrypt:0:8:1:abc:def')).toBe(false);
    expect(await verifyPassword('x', 'scrypt:16384:8:1::')).toBe(false);
  });
});
