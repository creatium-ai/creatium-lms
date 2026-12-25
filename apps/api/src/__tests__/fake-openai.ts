import { once } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import { type AddressInfo } from 'node:net';
import sharp from 'sharp';

export interface Asked {
  path: string | undefined;
  authorization: string | undefined;
  body: Record<string, unknown>;
}
interface Said {
  status?: number;
  body?: unknown;
}

const OPENAI = 'https://api.openai.com';

async function read(req: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  for await (const part of req) {
    parts.push(part as Buffer);
  }
  return JSON.parse(Buffer.concat(parts).toString()) as Record<string, unknown>;
}

/** A plain picture of the size that is asked for. */
export const plainPicture = (width = 1536, height = 1024): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 3, background: '#10515A' } })
    .png()
    .toBuffer();

export const pictureAnswer = (bytes: Buffer) => ({
  data: [{ b64_json: bytes.toString('base64') }],
});

/** A small server on this machine that stands in for OpenAI. The real one is never called. */
export async function startFakeOpenAi() {
  const asked: Asked[] = [];
  const good: Said = { body: pictureAnswer(await plainPicture()) };
  let say: () => Promise<Said> | Said = () => good;
  const server = createServer((req, res) => {
    void (async () => {
      asked.push({
        path: req.url,
        authorization: req.headers.authorization,
        body: await read(req),
      });
      const { status = 200, body } = await say();
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    })();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const here = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const toHere: typeof fetch = (url, init) => {
    if (typeof url !== 'string' || !url.startsWith(`${OPENAI}/`)) {
      throw new Error('only OpenAI may be called');
    }
    return fetch(url.replace(OPENAI, here), init);
  };
  return {
    asked,
    fetch: toHere,
    /** How it answers from now on. */
    says: (next: typeof say) => {
      say = next;
    },
    reset: () => {
      asked.length = 0;
      say = () => good;
    },
    close: async () => {
      server.close();
      await once(server, 'close');
    },
  };
}
export type FakeOpenAi = Awaited<ReturnType<typeof startFakeOpenAi>>;
