import { parseQuick } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { createTestContext } from '../test/helpers';
import { commands } from './commands/index';
import { formatQuickResult, quickSuggestionLabel, quickUndoAction } from './quick-format';

const NOW = '2026-12-17T10:00';
const TODAY = '2026-12-17';

function setup() {
  const { ctx } = createTestContext({ now: () => new Date(`${NOW}:00+07:00`) });
  return ctx.services.quick;
}

describe('quick-format', () => {
  it('tin trả lời sự kiện: tóm tắt + âm lịch + nút hoàn tác', () => {
    const r = setup().create({ text: 'giỗ ông 10/3 âm hằng năm' }, 'discord');
    const text = formatQuickResult(r, TODAY);
    expect(text).toContain('✅ Đã thêm sự kiện');
    expect(text).toContain('**Giỗ ông**');
    expect(text).toContain('🌙 Mùng 10 tháng Ba');
    expect(quickUndoAction(r).id).toMatch(/^quick:undo:event:\d+$/);
  });

  it('tin trả lời việc: giờ nhắc, lặp, cảnh báo', () => {
    const svc = setup();
    const r = svc.create({ text: 'mỗi sáng 7h uống thuốc', kind: 'task' }, 'discord');
    const text = formatQuickResult(r, TODAY);
    expect(text).toContain('✅ Đã thêm việc cần làm');
    expect(text).toContain('🔁');
    expect(text).toContain('🔔');
    const past = svc.create({ text: 'hôm nay mua sữa' }, 'discord', { remindDateOnly: true });
    expect(formatQuickResult(past, TODAY)).toContain('⚠️ Giờ nhắc đã qua');
  });

  it('nhãn nút gợi ý trong DM', () => {
    const p = (text: string) => parseQuick(text, { now: NOW });
    expect(quickSuggestionLabel(p('mai 9h họp nhóm'), TODAY)).toBe(
      '⏰ Thành lịch · Ngày mai 09:00',
    );
    expect(quickSuggestionLabel(p('mua sữa'), TODAY)).toBeNull();
    expect(quickSuggestionLabel(p('mai 9h'), TODAY)).toBeNull();
    expect(quickSuggestionLabel(p('mỗi sáng 7h uống thuốc'), TODAY)).toContain('🔁');
  });

  it('mọi lệnh dựng được JSON hợp lệ (mô tả ≤ 100 ký tự)', () => {
    const names = commands.map((c) => c.data.toJSON().name);
    expect(names).toContain('nhac');
    for (const c of commands) {
      const json = c.data.toJSON();
      expect(json.description.length).toBeLessThanOrEqual(100);
      for (const o of json.options ?? []) expect(o.description.length).toBeLessThanOrEqual(100);
    }
  });
});
