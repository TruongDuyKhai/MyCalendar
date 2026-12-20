import type { ButtonInteraction } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { createTestContext } from '../../test/helpers';
import type { BotDeps } from '../types';
import { habitButtons } from './habit-buttons';

/** Interaction giả: chỉ cần nội dung tin nhắn gốc và hàm update. */
function fakeClick(content = '🌙 **Tổng kết**') {
  const update = vi.fn(async (_: { content: string; components: unknown[] }) => undefined);
  const interaction = { message: { content, components: [] }, update };
  return { interaction: interaction as unknown as ButtonInteraction, update };
}

function setup() {
  const { ctx } = createTestContext({ now: () => new Date('2026-12-17T13:00:00Z') });
  const deps = { services: ctx.services } as unknown as BotDeps;
  return { s: ctx.services, deps };
}

describe('nút thói quen (habit:done:<id>:<ngày>)', () => {
  it('đánh dấu đã làm và ghi trạng thái vào tin nhắn', async () => {
    const { s, deps } = setup();
    const h = s.habits.create({ name: 'Thiền', emoji: '🧘' });
    const { interaction, update } = fakeClick();
    await habitButtons.execute(interaction, ['done', String(h.id), '2026-12-17'], deps);
    expect(s.habits.get(h.id).doneToday).toBe(true);
    expect(update.mock.calls[0]?.[0].content).toBe(
      '🌙 **Tổng kết**\n\n✅ Đã làm **🧘 Thiền** · 🔥 chuỗi **1** ngày',
    );
  });

  it('bấm lại, thói quen đã xoá hoặc ngày quá hạn bù: báo trong tin nhắn, không ném lỗi', async () => {
    const { s, deps } = setup();
    const h = s.habits.create({ name: 'Thiền' });
    const click = async (id: number, date: string) => {
      const { interaction, update } = fakeClick('x');
      await habitButtons.execute(interaction, ['done', String(id), date], deps);
      return update.mock.calls[0]?.[0].content;
    };
    await click(h.id, '2026-12-17');
    expect(await click(h.id, '2026-12-17')).toContain('đã được đánh dấu từ trước');
    expect(await click(h.id, '2026-10-01')).toContain('⚠️ Chỉ đánh dấu bù được');
    expect(await click(999, '2026-12-17')).toContain('không còn tồn tại');
  });

  it('nút sai định dạng: báo lỗi', async () => {
    const { deps } = setup();
    const { interaction } = fakeClick();
    await expect(habitButtons.execute(interaction, ['done', 'abc'], deps)).rejects.toThrow(
      'Nút không hợp lệ',
    );
  });
});
