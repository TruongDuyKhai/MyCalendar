import type { TaskDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { createSilentLogger } from '../../lib/logger';
import { createAiService, MAX_SUMMARY_CHARS } from './ai.service';
import { AiError, type TextModel } from './gemini';
import type { WeeklySummaryInput } from './weekly-prompt';

const input: WeeklySummaryInput = {
  from: '2026-12-14',
  to: '2026-12-20',
  notes: [],
  doneTasks: [{ title: 'Nộp báo cáo', due: null } as TaskDto],
  overdue: [],
  habits: [],
  upcoming: [],
};

function fakeModel(reply: () => Promise<string>) {
  const prompts: string[] = [];
  const model: TextModel = {
    provider: 'gemini',
    model: 'fake-model',
    async generate(req) {
      prompts.push(req.prompt);
      return reply();
    },
  };
  return { model, prompts };
}

describe('ai.service', () => {
  it('chưa cấu hình: trạng thái tắt, không tóm tắt', async () => {
    const ai = createAiService({ model: null, logger: createSilentLogger() });
    expect(ai.status()).toEqual({ configured: false, provider: 'gemini', model: null });
    expect(await ai.weeklySummary(input)).toBeNull();
  });

  it('tóm tắt, cắt độ dài, dùng lại kết quả trong 30 phút với cùng dữ liệu', async () => {
    let now = 0;
    const { model, prompts } = fakeModel(async () => `• ${'a'.repeat(2000)}`);
    const ai = createAiService({ model, logger: createSilentLogger(), now: () => now });
    expect(ai.status()).toEqual({ configured: true, provider: 'gemini', model: 'fake-model' });

    const first = await ai.weeklySummary(input);
    expect(first?.length).toBeLessThanOrEqual(MAX_SUMMARY_CHARS);
    await ai.weeklySummary(input);
    expect(prompts).toHaveLength(1);

    now += 31 * 60_000;
    await ai.weeklySummary(input);
    expect(prompts).toHaveLength(2);
    await ai.weeklySummary({ ...input, doneTasks: [], overdue: input.doneTasks });
    expect(prompts).toHaveLength(3);
  });

  it('tuần trống không gọi AI; lỗi thì trả null (bản tin vẫn gửi)', async () => {
    const { model, prompts } = fakeModel(async () => {
      throw new AiError('Gemini đang giới hạn lượt gọi (429)', 429);
    });
    const ai = createAiService({ model, logger: createSilentLogger() });
    expect(await ai.weeklySummary({ ...input, doneTasks: [] })).toBeNull();
    expect(prompts).toHaveLength(0);
    expect(await ai.weeklySummary(input)).toBeNull();
    expect(prompts).toHaveLength(1);
  });
});
