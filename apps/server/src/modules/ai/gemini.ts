import { z } from 'zod';

/*
 * Gọi Google Gemini (generateContent, REST v1beta) bằng fetch, không dùng SDK.
 * API key đi trong header `x-goog-api-key`, không bao giờ nằm trong URL, log hay thông báo lỗi.
 */

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface TextGenerationRequest {
  /** Chỉ dẫn hệ thống (vai trò, giọng văn, định dạng) */
  system: string;
  /** Nội dung cần xử lý */
  prompt: string;
  /** Giới hạn token đầu ra (gồm cả phần "suy nghĩ" của model, nếu có) */
  maxOutputTokens: number;
}

/** Model sinh văn bản. Test dùng bản giả lập. */
export interface TextModel {
  readonly provider: 'gemini';
  readonly model: string;
  generate(req: TextGenerationRequest): Promise<string>;
}

/** Lỗi khi gọi AI: thông báo tiếng Việt, an toàn để ghi log (không chứa API key). */
export class AiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }))
              .optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

const errorSchema = z.object({ error: z.object({ message: z.string().optional() }) });

/** Thông báo lỗi dễ hiểu theo mã HTTP; kèm thông điệp gốc của Google (đã cắt ngắn). */
function describeHttpError(status: number, detail: string | null): string {
  const tail = detail ? ` (${detail.slice(0, 200)})` : '';
  if (status === 429) return `Gemini đang giới hạn lượt gọi (429), thử lại sau${tail}`;
  if (status === 400 || status === 401 || status === 403) {
    return `Gemini từ chối yêu cầu (HTTP ${status}): kiểm tra GEMINI_API_KEY và GEMINI_MODEL${tail}`;
  }
  if (status === 404) return `Không có model này trên Gemini: kiểm tra GEMINI_MODEL${tail}`;
  return `Gemini lỗi HTTP ${status}${tail}`;
}

export function createGeminiModel(deps: {
  apiKey: string;
  model: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}): TextModel {
  const fetchFn = deps.fetchFn ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 30_000;
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(deps.model)}:generateContent`;

  return {
    provider: 'gemini',
    model: deps.model,

    async generate(req) {
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': deps.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: req.system }] },
            contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
            generationConfig: { maxOutputTokens: req.maxOutputTokens },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const timedOut = err instanceof Error && err.name === 'TimeoutError';
        throw new AiError(
          timedOut
            ? `Gemini không phản hồi sau ${Math.round(timeoutMs / 1000)} giây`
            : `Không kết nối được Gemini: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      const raw: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const parsed = errorSchema.safeParse(raw);
        const detail = parsed.success ? (parsed.data.error.message ?? null) : null;
        throw new AiError(describeHttpError(res.status, detail), res.status);
      }

      const parsed = responseSchema.safeParse(raw);
      if (!parsed.success) throw new AiError('Gemini trả dữ liệu không đúng định dạng');
      const { candidates, promptFeedback } = parsed.data;
      if (promptFeedback?.blockReason) {
        throw new AiError(`Gemini từ chối nội dung (${promptFeedback.blockReason})`);
      }
      const first = candidates?.[0];
      const text = (first?.content?.parts ?? [])
        .filter((p) => p.thought !== true)
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      if (!text) {
        throw new AiError(
          `Gemini không trả nội dung (finishReason: ${first?.finishReason ?? 'không rõ'})`,
        );
      }
      return text;
    },
  };
}
