import { describe, expect, it } from 'vitest';
import { AiError, createGeminiModel, GEMINI_API_BASE } from './gemini';

const KEY = 'test-key-not-real';

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { fn, calls };
}

const req = { system: 'Hệ thống', prompt: 'Dữ liệu', maxOutputTokens: 256 };
const errorOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (err) {
    return err as AiError;
  }
  throw new Error('Không ném lỗi');
};

describe('createGeminiModel', () => {
  it('gửi đúng endpoint, key trong header, ghép text và bỏ phần "thought"', async () => {
    const { fn, calls } = fakeFetch(200, {
      candidates: [
        {
          content: {
            parts: [{ text: 'nghĩ...', thought: true }, { text: '• Tuần ' }, { text: 'tốt' }],
          },
          finishReason: 'STOP',
        },
      ],
    });
    const model = createGeminiModel({ apiKey: KEY, model: 'gemini-3.5-flash-lite', fetchFn: fn });
    expect(await model.generate(req)).toBe('• Tuần tốt');

    const call = calls[0]!;
    expect(call.url).toBe(`${GEMINI_API_BASE}/models/gemini-3.5-flash-lite:generateContent`);
    expect(call.url).not.toContain(KEY);
    expect((call.init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    expect(JSON.parse(String(call.init.body))).toEqual({
      systemInstruction: { parts: [{ text: 'Hệ thống' }] },
      contents: [{ role: 'user', parts: [{ text: 'Dữ liệu' }] }],
      generationConfig: { maxOutputTokens: 256 },
    });
  });

  it('lỗi HTTP: thông báo dễ hiểu, kèm mã, không lộ key', async () => {
    const limited = createGeminiModel({
      apiKey: KEY,
      model: 'm',
      fetchFn: fakeFetch(429, { error: { code: 429, message: 'Quota exceeded' } }).fn,
    });
    const e429 = await errorOf(limited.generate(req));
    expect(e429).toBeInstanceOf(AiError);
    expect(e429.status).toBe(429);
    expect(e429.message).toContain('giới hạn lượt gọi');
    expect(e429.message).toContain('Quota exceeded');

    const badKey = createGeminiModel({
      apiKey: KEY,
      model: 'm',
      fetchFn: fakeFetch(400, { error: { message: 'API key not valid' } }).fn,
    });
    const e400 = await errorOf(badKey.generate(req));
    expect(e400.message).toContain('GEMINI_API_KEY');
    expect(e400.message).not.toContain(KEY);

    const notJson = createGeminiModel({
      apiKey: KEY,
      model: 'm',
      fetchFn: (async () => new Response('<html>', { status: 503 })) as typeof fetch,
    });
    expect((await errorOf(notJson.generate(req))).message).toBe('Gemini lỗi HTTP 503');
  });

  it('nội dung bị chặn hoặc rỗng: báo lỗi rõ', async () => {
    const blocked = createGeminiModel({
      apiKey: KEY,
      model: 'm',
      fetchFn: fakeFetch(200, { promptFeedback: { blockReason: 'SAFETY' } }).fn,
    });
    expect((await errorOf(blocked.generate(req))).message).toContain('SAFETY');

    const empty = createGeminiModel({
      apiKey: KEY,
      model: 'm',
      fetchFn: fakeFetch(200, {
        candidates: [{ content: { parts: [] }, finishReason: 'MAX_TOKENS' }],
      }).fn,
    });
    expect((await errorOf(empty.generate(req))).message).toContain('MAX_TOKENS');
  });

  it('lỗi mạng / quá thời gian', async () => {
    const down = createGeminiModel({
      apiKey: KEY,
      model: 'm',
      fetchFn: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });
    expect((await errorOf(down.generate(req))).message).toContain('Không kết nối được Gemini');

    const slow = createGeminiModel({
      apiKey: KEY,
      model: 'm',
      timeoutMs: 20,
      fetchFn: ((_: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        })) as typeof fetch,
    });
    expect((await errorOf(slow.generate(req))).message).toContain('không phản hồi');
  });
});
