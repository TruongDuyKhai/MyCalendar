/*
 * Lõi tính toán nhắc lịch: hàm thuần, không đụng DB/Discord, nên test được chặt.
 *
 * Một mốc nhắc (sự kiện E, offset o, lần diễn ra S) có fireAt = anchor(S) − o.
 * Nó được gửi khi:
 *   1. fireAt ≤ now                      (đã đến giờ)
 *   2. fireAt ≥ now − catchupMs          (không quá cũ; gửi bù tối đa catchupMs)
 *   3. fireAt ≥ E.updatedAt              (mốc chưa qua lúc lưu sự kiện, tránh nhắc "hồi tố")
 *   4. chưa có trong nhật ký gửi          (khoá eventId:offset:occurrenceStart)
 */

export interface ReminderSource {
  eventId: number;
  /** Mốc tính nhắc: giờ bắt đầu (có giờ) hoặc 8:00 ngày diễn ra (cả ngày) */
  anchorAt: number;
  /** Giờ bắt đầu của lần diễn ra, dùng làm khoá chống trùng */
  occurrenceStart: number;
  updatedAt: number;
  offsets: readonly number[];
}

export interface DueReminder {
  eventId: number;
  offsetMinutes: number;
  occurrenceStart: number;
  fireAt: number;
}

export const deliveryKey = (eventId: number, offsetMinutes: number, occurrenceStart: number) =>
  `${eventId}:${offsetMinutes}:${occurrenceStart}`;

export function computeDueReminders(
  sources: readonly ReminderSource[],
  options: { now: number; catchupMs: number; delivered: ReadonlySet<string> },
): DueReminder[] {
  const due: DueReminder[] = [];
  for (const s of sources) {
    for (const offsetMinutes of new Set(s.offsets)) {
      const fireAt = s.anchorAt - offsetMinutes * 60_000;
      if (fireAt > options.now) continue;
      if (fireAt < options.now - options.catchupMs) continue;
      if (fireAt < s.updatedAt) continue;
      if (options.delivered.has(deliveryKey(s.eventId, offsetMinutes, s.occurrenceStart))) continue;
      due.push({ eventId: s.eventId, offsetMinutes, occurrenceStart: s.occurrenceStart, fireAt });
    }
  }
  return due.sort((a, b) => a.fireAt - b.fireAt || a.eventId - b.eventId);
}
