import type { SessionInfo } from '../modules/auth/auth.service';

/** Kiểu Env của Hono: biến gắn vào context của mỗi request. */
export type HonoEnv = {
  Variables: {
    /** Có giá trị với mọi route đã qua middleware xác thực */
    session: SessionInfo | undefined;
  };
};
