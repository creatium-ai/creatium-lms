import { createServer, type IncomingMessage, type RequestListener, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sendWebhook, type Sending } from '../send.js';

const KB = 1024;
const closed: string[] = [];

/** Writes for as long as the other side reads, up to 50 MB. */
const endless: RequestListener = (req, res) => {
  let sent = 0;
  const more = () => {
    while (!res.destroyed && sent < 50 * KB * KB) {
      sent += 16 * KB;
      if (!res.write(Buffer.alloc(16 * KB, 'x'))) {
        res.once('drain', more);
        return;
      }
    }
  };
  req.socket.once('close', () => closed.push(String(sent)));
  more();
};

const ANSWERS: Record<string, RequestListener> = {
  '/ok': (_req, res) => res.writeHead(204).end(),
  '/fault': (_req, res) => res.writeHead(500).end('a stack trace'),
  '/moved': (_req, res) => res.writeHead(307, { location: '/ok' }).end(),
  '/odd': (_req, res) => res.writeHead(999).end(),
  '/upgrade': (_req, res) =>
    res.socket?.write('HTTP/1.1 101 Upgrade\r\nConnection: Upgrade\r\nUpgrade: other\r\n\r\n'),
  '/hangs-up': (req) => req.socket.destroy(),
  // Never answers.
  '/silent': () => undefined,
  // Says yes, and then never ends.
  '/half': (_req, res) => res.writeHead(200).write('a'),
  '/endless': endless,
};

interface Asked {
  path: string;
  method?: string;
  headers: IncomingMessage['headers'];
  body: string;
}
let server: Server;
let port: number;
let asked: Asked[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const { url: path = '', method, headers } = req;
      asked.push({ path, method, headers, body: Buffer.concat(chunks).toString('utf8') });
      ANSWERS[path]?.(req, res);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  ({ port } = server.address() as AddressInfo);
});
beforeEach(() => {
  asked = [];
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

const HERE = { allowThisMachine: true };
const at = (path: string, host = '127.0.0.1') => `http://${host}:${port}${path}`;
const send = (path: string, more: Partial<Sending> = {}) =>
  sendWebhook({ url: at(path), headers: {}, body: '{}', rules: HERE, ...more });

describe('what is sent', () => {
  it('posts the body as it is, as JSON, with the headers given', async () => {
    const body = '{"title":"Überblick 📚"}';
    await send('/ok', { body, headers: { 'webhook-id': 'one' } });
    expect(asked).toMatchObject([
      {
        method: 'POST',
        body,
        headers: {
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(body)),
          'webhook-id': 'one',
          connection: 'close',
        },
      },
    ]);
  });
});

describe('what comes back', () => {
  it.each([
    ['/ok', 204],
    ['/fault', 500],
    ['/odd', 999],
  ])('is the status code of %s, and nothing that was in the answer', async (path, status) => {
    expect(await send(path)).toEqual({ status });
  });

  it('is the status code of a redirect, which is not followed', async () => {
    expect(await send('/moved')).toEqual({ status: 307 });
    expect(asked.map(({ path }) => path)).toEqual(['/moved']);
  });

  it.each(['/upgrade', '/hangs-up'])('is unreachable when there is no answer: %s', async (path) => {
    expect(await send(path)).toEqual({ problem: 'unreachable' });
  });

  it('is unreachable when nothing listens there', async () => {
    const url = 'http://127.0.0.1:1/';
    expect(await send('', { url })).toEqual({ problem: 'unreachable' });
  });

  it('is too slow when the receiver does not answer in time', async () => {
    const started = Date.now();
    expect(await send('/silent', { timeoutMs: 100 })).toEqual({ problem: 'timed_out' });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('is the status code of an answer that never ends', async () => {
    expect(await send('/half', { timeoutMs: 100 })).toEqual({ status: 200 });
  });

  it('stops reading a huge answer, and hangs up', async () => {
    expect(await send('/endless', { timeoutMs: 10_000 })).toEqual({ status: 200 });
    await expect.poll(() => closed).toHaveLength(1);
    // What the sockets of both sides hold on to comes on top of the 64 KB that are read.
    expect(Number(closed[0])).toBeLessThan(10 * KB * KB);
  });
});

describe('where it may go', () => {
  it.each(['127.0.0.1', '2130706433', 'localhost', '[::1]', '[::ffff:127.0.0.1]'])(
    'does not reach this machine at %s on a live install',
    async (host) => {
      const live = { allowThisMachine: false };
      for (const scheme of ['http', 'https']) {
        const url = `${scheme}://${host}:${port}/ok`;
        expect(await send('', { url, rules: live })).toEqual({ problem: 'not_allowed' });
      }
      expect(asked).toEqual([]);
    },
  );

  it.each(['169.254.169.254', '[fd00:ec2::254]', '0.0.0.0', '224.0.0.1'])(
    'never goes to %s, not even while developing',
    async (host) => {
      const url = `https://${host}/`;
      expect(await send('', { url })).toEqual({ problem: 'not_allowed' });
    },
  );

  it('goes in the clear to this machine only', async () => {
    const url = `http://hooks.example.test:${port}/ok`;
    expect(await send('', { url })).toEqual({ problem: 'not_allowed' });
  });

  it('checks the address the connection is made to, whatever the name had before', async () => {
    const answers = ['203.0.113.7', '127.0.0.1'];
    const resolve = ((_host: string, _options: object, done: (...all: unknown[]) => void) => {
      done(null, [{ address: answers.shift(), family: 4 }]);
    }) as unknown as NonNullable<Sending['resolve']>;
    // Somebody looks first, and finds a harmless address.
    const seen = await new Promise((done) => resolve('', {}, (_error, found) => done(found)));
    expect(seen).toEqual([{ address: '203.0.113.7', family: 4 }]);
    const rules = { allowThisMachine: false };
    const url = `https://hooks.example.test:${port}/ok`;
    expect(await send('', { url, rules, resolve })).toEqual({ problem: 'not_allowed' });
    expect(answers).toEqual([]);
    expect(asked).toEqual([]);
  });
});
