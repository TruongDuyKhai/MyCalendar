/*
 * Webhook Discord giả lập cho test sao lưu: nhận POST multipart, trả tin nhắn qua
 * GET /webhooks/<id>/<token>/messages/<id>, phục vụ file đính kèm qua URL CDN giả.
 */

export const FAKE_WEBHOOK_URL =
  'https://discord.com/api/webhooks/123456789012345678/fake-token_ABC-123';
const API = 'https://discord.com/api/v10/webhooks/123456789012345678/fake-token_ABC-123';
export const FAKE_GUILD_ID = '111111111111111111';
export const FAKE_CHANNEL_ID = '222222222222222222';

export interface FakeMessage {
  id: string;
  content: string;
  files: Map<string, Buffer>;
}

export function createFakeDiscord() {
  const messages = new Map<string, FakeMessage>();
  let nextId = 900000000000000001n;
  let failNextPost: number | null = null;

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const messageJson = (m: FakeMessage) => ({
    id: m.id,
    channel_id: FAKE_CHANNEL_ID,
    content: m.content,
    attachments: [...m.files.entries()].map(([filename, data]) => ({
      filename,
      size: data.length,
      url: `https://cdn.discordapp.test/attachments/${m.id}/${filename}?ex=1`,
    })),
  });

  const fakeFetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const pathOnly = `${url.origin}${url.pathname}`;

    if (method === 'POST' && pathOnly === API) {
      if (failNextPost) {
        const status = failNextPost;
        failNextPost = null;
        return json({ message: 'Fake error' }, status);
      }
      const form = init.body as FormData;
      const files = new Map<string, Buffer>();
      let content = '';
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') {
          if (key === 'content') content = value;
        } else {
          files.set(value.name, Buffer.from(await value.arrayBuffer()));
        }
      }
      const id = String(nextId++);
      const message: FakeMessage = { id, content, files };
      messages.set(id, message);
      return json(messageJson(message));
    }
    if (method === 'GET' && pathOnly === API) {
      return json({
        id: '123456789012345678',
        guild_id: FAKE_GUILD_ID,
        channel_id: FAKE_CHANNEL_ID,
      });
    }
    const msg = /\/messages\/(\d+)$/.exec(url.pathname);
    if (method === 'GET' && msg && pathOnly.startsWith(API)) {
      const m = messages.get(msg[1] ?? '');
      return m ? json(messageJson(m)) : json({ message: 'Unknown Message', code: 10008 }, 404);
    }
    const cdn = /^\/attachments\/(\d+)\/(.+)$/.exec(url.pathname);
    if (method === 'GET' && url.hostname === 'cdn.discordapp.test' && cdn) {
      const data = messages.get(cdn[1] ?? '')?.files.get(decodeURIComponent(cdn[2] ?? ''));
      return data ? new Response(new Uint8Array(data)) : new Response('Not found', { status: 404 });
    }
    return new Response('Unexpected request', { status: 500 });
  };

  return {
    fetch: fakeFetch as typeof fetch,
    messages,
    /** Lần POST kế tiếp trả lỗi HTTP này */
    failNextPost(status: number) {
      failNextPost = status;
    },
    /** Link tin nhắn như "Copy Message Link" */
    link: (id: string) => `https://discord.com/channels/${FAKE_GUILD_ID}/${FAKE_CHANNEL_ID}/${id}`,
    /** Thêm một tin nhắn do webhook gửi (dùng cho tình huống lạ) */
    addMessage(files: Map<string, Buffer>, content = '') {
      const id = String(nextId++);
      messages.set(id, { id, content, files });
      return id;
    },
  };
}
