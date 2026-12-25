import { createServer, type RequestListener, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { oldLms, originOf, type OldLms } from '../old-lms.js';

const KEY = 'k'.repeat(43);
const HERE = { allowThisMachine: true };
const PUBLIC = { allowThisMachine: false, publicOnly: true };

let server: Server;
let origin: string;
let answer: RequestListener;
let asked: { path?: string; body: unknown; range?: string }[];
let old: OldLms;

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body: unknown = JSON.parse(Buffer.concat(chunks).toString());
      asked.push({ path: req.url, body, range: req.headers.range });
      answer(req, res);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});
beforeEach(() => {
  asked = [];
  old = oldLms(origin, HERE);
});

const says =
  (status: number, body?: unknown, headers = {}): RequestListener =>
  (_req, res) =>
    res.writeHead(status, headers).end(body === undefined ? '' : JSON.stringify(body));
const refuses = (status: number, code: string) =>
  says(status, { error: { code, message: 'secret words', requestId: 'r1' } });
const trouble = (kind: string) => ({ trouble: kind });

describe('the address of the old LMS', () => {
  it('is only its origin, and only over HTTPS', () => {
    expect(originOf(' https://lms.example.test/admin?x=1#code ', PUBLIC)).toBe(
      'https://lms.example.test',
    );
    for (const wrong of [
      'http://lms.example.test',
      'lms.example.test',
      'ftp://lms.example.test',
      'https://me:secret@lms.example.test',
      '',
    ]) {
      expect(() => originOf(wrong, PUBLIC)).toThrow('not_allowed');
    }
  });

  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.9',
    '192.168.1.1',
    '100.64.0.1',
    '169.254.169.254',
    '2130706433',
    '[::1]',
    '[fd00::1]',
    '[::ffff:10.1.2.3]',
    '[64:ff9b::10.1.2.3]',
    'localhost',
    '[fec0::1]',
    '[64:ff9b:1::a01:203]',
    '[2002:a01:203::]',
    '[2001:0:a01:203::]',
    '[::a01:203]',
  ])('is never %s', async (host) => {
    const inside = oldLms(`https://${host}`, PUBLIC);
    await expect(inside.connect(KEY)).rejects.toMatchObject(trouble('not_allowed'));
  });
});

describe('asking the old LMS', () => {
  it('sends the key in the body, and reads the answer', async () => {
    const page = { rows: [{ id: '1', name: null }], next: ['1'] };
    answer = says(200, page);
    expect(await old.rows(KEY, 'users', null)).toEqual(page);
    expect(asked).toEqual([
      { path: '/move/rows', body: { key: KEY, table: 'users', after: null } },
    ]);
  });

  it('never follows a redirect', async () => {
    answer = says(307, undefined, { location: `${origin}/elsewhere` });
    await expect(old.pause(KEY)).rejects.toMatchObject(trouble('not_an_lms'));
    expect(asked).toHaveLength(1);
  });

  it.each([
    [404, 'not_found', 'gone'],
    [403, 'company_closed', 'gone'],
    [409, 'conflict', 'not_paused'],
    [429, 'too_many_requests', 'later'],
    [503, 'storage_unavailable', 'later'],
    [400, 'validation_failed', 'not_an_lms'],
    [422, 'file_missing', 'file_missing'],
  ])('knows what %i %s means, and keeps the words out', async (status, code, kind) => {
    answer = refuses(status, code);
    const failed: unknown = await old.size(KEY).catch((err: unknown) => err);
    expect(failed).toMatchObject(trouble(kind));
    expect(String(failed)).not.toContain('secret words');
  });

  it('is not fooled by a web page that says yes to everything', async () => {
    answer = (_req, res) => res.writeHead(200).end('<html>Welcome</html>');
    await expect(old.connect(KEY)).rejects.toMatchObject(trouble('not_an_lms'));
    await expect(old.pause(KEY)).rejects.toMatchObject(trouble('not_an_lms'));
    await expect(old.finish(KEY)).rejects.toMatchObject(trouble('not_an_lms'));
    answer = (_req, res) => res.writeHead(404).end('<html>Not here</html>');
    await expect(old.connect(KEY)).rejects.toMatchObject(trouble('not_an_lms'));
  });

  it('takes no more than an answer of ours can have', async () => {
    const small = (limits: object) => oldLms(origin, HERE, undefined, limits);
    const page = { rows: [{ id: 'a "quoted, [text] {' }, { id: '2' }], next: null };
    answer = says(200, page);
    // Four lists and objects, and two commas between them.
    expect(await small({ jsonValues: 6 }).rows(KEY, 'users', null)).toEqual(page);
    for (const limits of [{ jsonValues: 5 }, { jsonBytes: 20 }]) {
      const asking = small(limits).rows(KEY, 'users', null);
      await expect(asking).rejects.toMatchObject(trouble('not_an_lms'));
    }
  });

  it.each([
    ['pause', 200],
    ['finish', 200],
    ['cancel', 200],
    ['cancel', 404],
  ] as const)('hangs up when a %s is answered with %i and no end', async (act, status) => {
    const closed = new Promise((done) => {
      answer = (_req, res) => {
        res.writeHead(status);
        const more = setInterval(() => res.write('x'.repeat(8192)), 1);
        res.on('close', () => {
          clearInterval(more);
          done(true);
        });
      };
    });
    await expect(old[act](KEY)).rejects.toMatchObject(trouble('not_an_lms'));
    expect(await closed).toBe(true);
  });

  it('does not wait for one that is silent, or that only drips', async () => {
    answer = () => undefined;
    const silent = oldLms(origin, HERE, undefined, { silentMs: 30 });
    await expect(silent.size(KEY)).rejects.toMatchObject(trouble('later'));
    answer = (_req, res) => {
      const more = setInterval(() => res.write(' '), 5);
      res.on('close', () => clearInterval(more));
    };
    const slow = oldLms(origin, HERE, undefined, { answerMs: 80 });
    await expect(slow.size(KEY)).rejects.toMatchObject(trouble('later'));
  });

  it('tries again later when nobody answers or the connection breaks', async () => {
    answer = (_req, res) => res.destroy();
    await expect(old.size(KEY)).rejects.toMatchObject(trouble('later'));
    answer = (_req, res) => {
      res.writeHead(200, { 'content-length': '100' });
      res.write('{"rows"');
      setTimeout(() => res.destroy(), 20);
    };
    await expect(old.size(KEY)).rejects.toMatchObject(trouble('later'));
  });
});

describe('a file', () => {
  const FILE = { of: 'video', id: '11111111-1111-4111-8111-111111111111' } as const;

  it('comes whole, or from where it broke off', async () => {
    answer = (_req, res) => res.writeHead(200, { 'content-length': '3' }).end('abc');
    const whole = await old.file(KEY, FILE);
    expect(whole.length).toBe(3);
    whole.body.resume();
    answer = (_req, res) => res.writeHead(206, { 'content-length': '1' }).end('c');
    const rest = await old.file(KEY, FILE, 2);
    expect(rest.length).toBe(1);
    rest.body.resume();
    expect(asked.map(({ range }) => range)).toEqual([undefined, 'bytes=2-']);
  });

  it('is refused when it starts again although only the rest was asked for', async () => {
    answer = (_req, res) => res.writeHead(200, { 'content-length': '3' }).end('abc');
    await expect(old.file(KEY, FILE, 2)).rejects.toMatchObject(trouble('not_an_lms'));
  });
});
