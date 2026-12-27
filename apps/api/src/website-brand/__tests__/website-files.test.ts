import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { websiteOf } from '../address.js';
import { deadline, websiteReader } from '../website-files.js';

describe('an address somebody types', () => {
  it.each([
    ['plumfield.example', 'https://plumfield.example/'],
    [' www.plumfield.example/en ', 'https://www.plumfield.example/en'],
    ['http://plumfield.example', 'https://plumfield.example/'],
    ['https://plumfield.example/?ref=mail#top', 'https://plumfield.example/'],
  ])('%s', (typed, address) => {
    expect(websiteOf(typed)?.href).toBe(address);
  });

  it.each([
    'plumfield',
    'localhost',
    '127.0.0.1',
    '2130706433',
    '0x7f.1',
    '[::1]',
    'plumfield.example:8080',
    'https://user:word@plumfield.example',
    'ftp://plumfield.example',
    'javascript:alert(1)',
    'two words',
  ])('is refused: %s', (typed) => {
    expect(websiteOf(typed)).toBeUndefined();
  });
});

describe('reading a file', () => {
  const url = new URL('https://plumfield.example/');
  const HTML = { headers: { 'content-type': 'text/html' } };

  it('stops at the most it may read, and closes the connection', async () => {
    let isClosed = false;
    const endless = new ReadableStream<Uint8Array>({
      pull: (to) => to.enqueue(Buffer.from('a'.repeat(1000))),
      cancel: () => {
        isClosed = true;
      },
    });
    const read = websiteReader(() => Promise.resolve(new Response(endless, HTML)), deadline());
    expect(await read(url, ['text/html'], 2500)).toMatchObject({
      bytes: Buffer.from('a'.repeat(2500)),
      isWhole: false,
    });
    expect(isClosed).toBe(true);
  });

  it('unpacks a packed file, and no more of it than it may read', async () => {
    const packed = gzipSync('a'.repeat(5_000_000));
    const headers = { 'content-type': 'text/html', 'content-encoding': 'gzip' };
    const read = websiteReader(
      () => Promise.resolve(new Response(packed, { headers })),
      deadline(),
    );
    expect((await read(url, ['text/html'], 2500))?.bytes.toString()).toBe('a'.repeat(2500));
  });

  it('gives up when the time for everything is over', async () => {
    const silent = (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_done, fail) => {
        init?.signal?.addEventListener('abort', () => fail(new Error('too late')));
      });
    await expect(
      websiteReader(silent, AbortSignal.timeout(20))(url, ['text/html'], 100),
    ).resolves.toBeUndefined();
  });
});
