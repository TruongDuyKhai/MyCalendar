import { z } from 'zod';

export const loginInputSchema = z.object({
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(256),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export interface MeResponse {
  authenticated: true;
  /** ISO 8601 */
  expiresAt: string;
}
