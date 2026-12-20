import type { ActionRowBuilder, ButtonInteraction, Message } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { createTestContext } from '../test/helpers';
import { captureDirectMessage, shouldAutoCreate, splitCaptureText } from './capture';
import { quickButtons } from './components/quick-buttons';
import type { BotDeps } from './types';

// 10:00 Thứ Năm 17/12/2026 giờ Việt Nam.
function setup() {
  const { ctx } = createTestContext({ now: () => new Date('2026-12-17T03:00:00Z') });
  const deps = { services: ctx.services, env: ctx.env, logger: ctx.logger } as unknown as BotDeps;
  return { s: ctx.services, deps };
}

type Reply = { content: string; components: ActionRowBuilder[] };
const ids = (r: Reply) =>
  r.components.flatMap((row) =>
    (row.toJSON() as { components: { custom_id: string }[] }).components.map((c) => c.custom_id),
  );

async function send(deps: BotDeps, content: string) {
  const reply = vi.fn(async (_: Reply) => undefined);
  const message = { content, attachments: { size: 0 }, reply } as unknown as Message;
  await captureDirectMessage(message, deps);
  return reply.mock.calls[0]![0];
}

describe('tin DM: tự hiểu thành lịch / việc', () => {
  it('tiền tố "!" ép lưu ghi chú', () => {
    expect(splitCaptureText('  ! mai 9h họp ')).toEqual({ text: 'mai 9h họp', forceNote: true });
    expect(splitCaptureText('mai 9h họp')).toEqual({ text: 'mai 9h họp', forceNote: false });
  });

  it('chỉ tự tạo khi câu đủ rõ', () => {
    const { s } = setup();
    const ok = (text: string) => shouldAutoCreate(text, s.quick.preview(text), '2026-12-17');
    expect(ok('mai 9h họp nhóm')).toBe(true);
    expect(ok('thứ 6 đi chợ')).toBe(true);
    expect(ok('hôm nay 15h gọi mẹ')).toBe(true);
    expect(ok('mỗi sáng 7h uống thuốc')).toBe(true);
    expect(ok('30p sau nhắc đi tắm')).toBe(true);
    expect(ok('hôm nay mệt quá')).toBe(false);
    expect(ok('ý tưởng viết blog')).toBe(false);
    expect(ok('mai 9h họp nhóm #congviec')).toBe(false);
  });

  it('câu có ngày giờ → tạo sự kiện ngay, kèm Hoàn tác + Giữ làm ghi chú; không tạo ghi chú', async () => {
    const { s, deps } = setup();
    const r = await send(deps, 'mai 9h họp nhóm');
    expect(r.content).toContain('✅ Đã thêm sự kiện');
    const event = s.events.list('2026-12-18', '2026-12-18')[0]!;
    expect(event.title).toBe('Họp nhóm');
    expect(ids(r)).toEqual([`quick:undo:event:${event.id}`, `quick:keep:event:${event.id}`]);
    expect(s.notes.summary().total).toBe(0);
  });

  it('không có thời gian, có #tag, bắt đầu bằng "!" hoặc tắt chế độ tự hiểu → ghi chú', async () => {
    const { s, deps } = setup();
    expect((await send(deps, 'hôm nay mệt quá')).content).toContain('📥 Đã lưu vào Hộp thư');
    expect((await send(deps, 'mai đi chợ #nha')).content).toContain('📥');

    const forced = await send(deps, '!mai 9h họp nhóm');
    expect(forced.content).toContain('📥');
    expect(ids(forced).some((id) => id.startsWith('quick:note:'))).toBe(true);

    s.settings.update({ dmCapture: { autoCreate: false } });
    expect((await send(deps, 'mai 9h họp nhóm')).content).toContain('📥');
    expect(s.notes.summary().total).toBe(4);
    expect(s.events.list('2026-12-18', '2026-12-18')).toEqual([]);
    const bodies = s.notes.list().items.map((n) => n.displayTitle);
    expect(bodies).toContain('mai 9h họp nhóm');
  });
});

describe('nút 📝 Giữ làm ghi chú (quick:keep)', () => {
  function click(original: string | null) {
    const update = vi.fn(async (_: Reply) => undefined);
    const interaction = {
      message: {
        reference: { messageId: '1' },
        fetchReference: async () => {
          if (original === null) throw new Error('Unknown Message');
          return { content: original };
        },
      },
      update,
    } as unknown as ButtonInteraction;
    return { interaction, update };
  }

  it('xoá sự kiện, lưu nguyên văn tin nhắn thành ghi chú', async () => {
    const { s, deps } = setup();
    const r = await send(deps, 'mai 9h họp nhóm');
    const [, , kind, id] = ids(r)[1]!.split(':');
    const { interaction, update } = click('mai 9h họp nhóm');
    await quickButtons.execute(interaction, ['keep', kind!, id!], deps);

    expect(s.events.list('2026-12-18', '2026-12-18')).toEqual([]);
    const note = s.notes.list().items[0]!;
    expect(note).toMatchObject({ inbox: true, source: 'discord', displayTitle: 'mai 9h họp nhóm' });
    expect(update.mock.calls[0]![0].content).toContain('📥 Đã lưu vào Hộp thư');
    expect(ids(update.mock.calls[0]![0])).toEqual([`note:del:${note.id}`]);
  });

  it('không đọc được tin gốc thì dùng tiêu đề; bấm lại khi đã xoá thì báo không còn', async () => {
    const { s, deps } = setup();
    const r = await send(deps, 'thứ 6 nộp báo cáo');
    const [, , kind, id] = ids(r)[1]!.split(':');
    await quickButtons.execute(click(null).interaction, ['keep', kind!, id!], deps);
    expect(s.notes.list().items[0]?.displayTitle).toBe('Nộp báo cáo');

    const again = click('x');
    await quickButtons.execute(again.interaction, ['keep', kind!, id!], deps);
    expect(again.update.mock.calls[0]![0].content).toContain('không còn tồn tại');
  });
});
