import { useEffect, useState } from 'react';
import { nowWall } from '../lib/wallTime';

/** Giờ hiện tại theo múi giờ ('YYYY-MM-DDTHH:mm'), tự cập nhật mỗi phút (để "quá hạn" đổi đúng lúc). */
export function useNowWall(timeZone: string): string {
  const [value, setValue] = useState(() => nowWall(timeZone).slice(0, 16));
  useEffect(() => {
    const tick = () => setValue(nowWall(timeZone).slice(0, 16));
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [timeZone]);
  return value;
}
