import { createHash } from 'node:crypto';
import type { AiStatus } from '@mc/shared';
import type { Logger } from '../../lib/logger';
import { truncateMessage } from '../../lib/text';
import { AiError, type TextModel } from './gemini';
import {
  buildWeeklyPrompt,
  hasWeeklyContent,
  WEEKLY_SYSTEM_PROMPT,
  type WeeklySummaryInput,
} from './weekly-prompt';

/** Đoạn tóm tắt dài tối đa bấy nhiêu ký tự (cả bản tin phải dưới 2000). */
export const MAX_SUMMARY_CHARS = 700;
/** Token đầu ra: đủ cho ~120 từ tiếng Việt cộng phần "suy nghĩ" tối thiểu của model. */
const MAX_OUTPUT_TOKENS = 1024;
/** Cùng dữ liệu trong khoảng này thì dùng lại kết quả (xem trước rồi gửi không gọi 2 lần). */
const CACHE_MS = 30 * 60_000;

export interface AiServiceDeps {
  /** null = chưa đặt GEMINI_API_KEY */
  model: TextModel | null;
  logger: Logger;
  now?: () => number;
}

export function createAiService(deps: AiServiceDeps) {
  const { model, logger } = deps;
  const now = deps.now ?? Date.now;
  let cache: { key: string; at: number; text: string } | null = null;

  return {
    status(): AiStatus {
      return { configured: model !== null, provider: 'gemini', model: model?.model ?? null };
    },

    /**
     * Tóm tắt tuần bằng AI. null khi chưa cấu hình, tuần trống, hoặc gọi lỗi (đã ghi log):
     * bản tin vẫn gửi bình thường, chỉ thiếu đoạn này.
     */
    async weeklySummary(input: WeeklySummaryInput): Promise<string | null> {
      if (!model || !hasWeeklyContent(input)) return null;
      const prompt = buildWeeklyPrompt(input);
      const key = createHash('sha256').update(`${model.model}\n${prompt}`).digest('hex');
      if (cache && cache.key === key && now() - cache.at < CACHE_MS) return cache.text;
      try {
        const raw = await model.generate({
          system: WEEKLY_SYSTEM_PROMPT,
          prompt,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        });
        const text = truncateMessage(raw, MAX_SUMMARY_CHARS);
        cache = { key, at: now(), text };
        logger.info({ model: model.model, promptChars: prompt.length }, 'Đã tóm tắt tuần bằng AI');
        return text;
      } catch (err) {
        const message = err instanceof AiError ? err.message : String(err);
        logger.warn({ model: model.model, err: message }, 'Tóm tắt bằng AI thất bại');
        return null;
      }
    },
  };
}

export type AiService = ReturnType<typeof createAiService>;
