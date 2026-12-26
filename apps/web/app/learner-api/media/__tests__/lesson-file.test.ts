// @vitest-environment node
import { createServer, get, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerLessonFile, fileIn, itemIn } from '../answer-lesson-file';

const COURSE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const ITEM = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a02';
const FILE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a03';
const POLICY = "default-src 'none'; frame-ancestors 'self'";
const HEADERS = {
  'content-type': 'application/pdf',
  'content-disposition': "inline; filename*=UTF-8''Price%20list.pdf",
  'content-security-policy': POLICY,
  'accept-ranges': 'bytes',
  'cache-control': 'private, no-store',
  'set-cookie': 'secret=1',
};
const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function listen(answer: RequestListener): Promise<string> {
  const server = createServer(answer);
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

type Query = Record<string, string>;

/** The web app in front of an API that answers this way. */
async function site(
  api: RequestListener,
  query: Query = { courseId: COURSE, itemId: ITEM },
  cookies: Query = { lms_access_token: 'theirs' },
) {
  const heard = vi.fn(api);
  const baseUrl = await listen(heard);
  const at = 'courseId' in query ? itemIn(query) : fileIn(query);
  const address = await listen(
    (req, res) =>
      void answerLessonFile(Object.assign(req, { cookies, query }), res, at, { baseUrl }),
  );
  return { address, heard };
}

/** What a browser gets that asks for this place. `fetch` may not say so itself. */
const seen = (address: string, dest: string) =>
  new Promise<[number | undefined, string | undefined]>((resolve, reject) => {
    get(address, { headers: { 'sec-fetch-dest': dest } }, (res) => {
      res.resume();
      resolve([res.statusCode, res.headers.location]);
    }).on('error', reject);
  });

const whole: RequestListener = (_req, res) => {
  res.writeHead(200, { ...HEADERS, 'content-length': 5 }).end('%PDF-');
};

describe('the file of a lesson', () => {
  it('comes with what the API says of it, and nothing else of its headers', async () => {
    const { address, heard } = await site(whole);
    const got = await fetch(address);
    expect(await got.text()).toBe('%PDF-');
    expect(Object.fromEntries(got.headers)).toMatchObject({
      'content-type': 'application/pdf',
      'content-length': '5',
      'content-disposition': HEADERS['content-disposition'],
      'content-security-policy': POLICY,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    });
    expect(got.headers.has('set-cookie')).toBe(false);
    const asked = heard.mock.calls[0]?.[0];
    expect(asked?.url).toBe(`/me/courses/${COURSE}/items/${ITEM}/file`);
    expect(asked?.headers.authorization).toBe('Bearer theirs');
  });

  it('comes in the part that was asked for', async () => {
    const { address } = await site((req, res) => {
      const range = { 'content-range': 'bytes 0-1/900', 'content-length': 2 };
      res.writeHead(req.headers.range === 'bytes=0-1' ? 206 : 500, { ...HEADERS, ...range });
      res.end('%P');
    });
    const got = await fetch(address, { headers: { range: 'bytes=0-1' } });
    expect(got.status).toBe(206);
    expect(got.headers.get('content-range')).toBe('bytes 0-1/900');
    expect(await got.text()).toBe('%P');
  });

  it('is passed on as it arrives, not once all of it is there', async () => {
    let finish: () => void = () => undefined;
    const { address } = await site((_req, res) => {
      res.writeHead(200, { ...HEADERS, 'content-length': 10 });
      res.write('%PDF-');
      finish = () => res.end('12345');
    });
    const reader = (await fetch(address)).body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('%PDF-');
    finish();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('12345');
  });

  it('is a broken download, not a finished one, when the API breaks it off', async () => {
    const { address } = await site((_req, res) => {
      res.writeHead(200, { ...HEADERS, 'content-length': 10 });
      res.write('%PDF-', () => res.destroy());
    });
    await expect(fetch(address).then((got) => got.text())).rejects.toThrow();
  });

  it('is asked for as a download, and by its author by its own id', async () => {
    const learner = await site(whole, { courseId: COURSE, itemId: ITEM, download: 'true' });
    await fetch(learner.address);
    expect(learner.heard.mock.calls[0]?.[0].url).toMatch(/\/file\?download=true$/);
    const author = await site(whole, { fileId: FILE });
    await fetch(author.address);
    expect(author.heard.mock.calls[0]?.[0].url).toBe(`/lesson-files/${FILE}/file`);
  });

  it('is asked for by the id of the file the lesson had when it was opened', async () => {
    const query = { courseId: COURSE, itemId: ITEM, fileId: FILE, download: 'true' };
    const { address, heard } = await site(whole, query);
    await fetch(address);
    expect(heard.mock.calls[0]?.[0].url).toBe(
      `/me/courses/${COURSE}/items/${ITEM}/file?fileId=${FILE}&download=true`,
    );
  });

  it.each([
    [404, 404],
    [409, 409],
    [503, 502],
  ])('keeps a refusal that has no words, as the answer to HEAD: %s', async (status, got) => {
    const { address } = await site((_req, res) => void res.writeHead(status).end());
    const answer = await fetch(address, { method: 'HEAD' });
    expect(answer.status).toBe(got);
    expect(answer.headers.get('cache-control')).toBe('no-store');
  });

  it('sends a tab that cannot have it to the lesson, and a frame or a download nowhere', async () => {
    const refused: RequestListener = (_req, res) => {
      res.writeHead(409, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'conflict', message: 'x', requestId: 'r-1' } }));
    };
    const go = async (dest: string, query?: Query) => {
      const { address } = await site(refused, query);
      return seen(address, dest);
    };
    expect(await go('document')).toEqual([303, `/courses/${COURSE}/items/${ITEM}`]);
    expect(await go('iframe')).toEqual([409, undefined]);
    const download = { courseId: COURSE, itemId: ITEM, download: 'true' };
    expect(await go('document', download)).toEqual([409, undefined]);
    expect(await go('document', { fileId: FILE })).toEqual([409, undefined]);
  });

  it('is a download, for no other site, when the API says nothing of it', async () => {
    const { address } = await site((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/pdf' }).end('x');
    });
    const { headers } = await fetch(address);
    expect(headers.get('content-disposition')).toBe('attachment');
    expect(headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });

  it('is never a page of this site', async () => {
    const { address } = await site((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<script>1</script>');
    });
    const got = await fetch(address);
    expect(got.status).toBe(502);
    expect(await got.text()).not.toContain('script');
  });

  it.each([
    ['nobody is signed in', { courseId: COURSE, itemId: ITEM }, {}, 401],
    ['the id is a path', { courseId: COURSE, itemId: '../../people' }, undefined, 404],
    ['the file is a path', { courseId: COURSE, itemId: ITEM, fileId: '../x' }, undefined, 404],
  ])('asks the API nothing when %s', async (_, query, cookies, status) => {
    const { address, heard } = await site(whole, query, cookies);
    expect((await fetch(address)).status).toBe(status);
    expect(heard).not.toHaveBeenCalled();
  });
});
