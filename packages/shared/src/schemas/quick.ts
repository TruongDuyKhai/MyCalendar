import { z } from 'zod';
import type { QuickParse } from '../nl/quick-parse';
import type { EventDto } from './events';
import type { TaskDto } from './tasks';

/** Độ dài tối đa của một câu nhập nhanh. */
export const QUICK_TEXT_MAX = 300;

export const QUICK_KIND_CHOICES = ['auto', 'event', 'task'] as const;
export type QuickKindChoice = (typeof QUICK_KIND_CHOICES)[number];
export const QUICK_KIND_LABELS: Record<QuickKindChoice, string> = {
  auto: 'Tự đoán',
  event: 'Sự kiện',
  task: 'Việc cần làm',
};

/** POST /api/quick: tạo sự kiện / việc từ một câu tiếng Việt. */
export const quickInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Hãy nhập nội dung')
    .max(QUICK_TEXT_MAX, `Tối đa ${QUICK_TEXT_MAX} ký tự`),
  kind: z.enum(QUICK_KIND_CHOICES).optional(),
});
export type QuickInput = z.input<typeof quickInputSchema>;

export type QuickCreateResult =
  | { kind: 'event'; event: EventDto; parse: QuickParse }
  | { kind: 'task'; task: TaskDto; parse: QuickParse };

/** Câu mẫu (gợi ý trên web, mô tả lệnh /nhac). */
export const QUICK_EXAMPLES = [
  'mai 9h họp nhóm',
  'thứ 6 tuần sau 14h30 đi khám ở BV Bạch Mai',
  '30 phút nữa gọi mẹ',
  'mỗi sáng 7h uống thuốc',
  'giỗ ông 10/3 âm hằng năm',
  'nộp báo cáo hạn cuối tháng',
] as const;
