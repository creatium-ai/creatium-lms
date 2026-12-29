// @vitest-environment node
import { CAPTIONS_MAX_BYTES } from '@open-lms/contracts';
import { describe, expect, it, vi } from 'vitest';
import { deleteCaptions, forwardCaptions, listCaptions, readMyCaptions } from '../video-captions';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const API = 'http://api.test';
const VIDEO = '55555555-5555-4555-8555-555555555501';
const GERMAN = { videoId: VIDEO, language: 'de' };
const AT = `/videos/${VIDEO}/captions`;
const SAVED = '2026-05-01T08:00:00.000Z';
const LIST = { languages: ['de'], savedAt: { de: SAVED } };

const answering = (body: unknown = LIST) => vi.fn(async () => Response.json(body));
const session = (send: typeof fetch) => ({ token: 'token-abc', baseUrl: API, fetch: send });
const upload = (length: number, query = '') =>
  new Request(`http://lms.test/x${query}`, {
    method: 'PUT',
    body: 'WEBVTT',
    headers: { 'content-length': String(length) },
  });
const sent = (send: ReturnType<typeof answering>) => {
  const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
  return [init.method, url];
};

describe('the captions of a video', () => {
  it('are asked for at their own address, and a file goes on as it is', async () => {
    const send = answering();
    expect(await forwardCaptions(upload(6), GERMAN, session(send))).toEqual({
      ok: true,
      data: LIST,
    });
    expect(sent(send)).toEqual(['PUT', `${API}${AT}/de`]);
    const [, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('WEBVTT');
    const gone = answering();
    await deleteCaptions(new Request('http://lms.test/x'), GERMAN, session(gone));
    expect(sent(gone)).toEqual(['DELETE', `${API}${AT}/de`]);
    const list = answering();
    await listCaptions(VIDEO, session(list));
    expect(sent(list)).toEqual(['GET', `${API}${AT}`]);
    const mine = answering({ language: 'de', vtt: 'WEBVTT' });
    await readMyCaptions(GERMAN, session(mine));
    expect(sent(mine)).toEqual(['GET', `${API}/me${AT}/de`]);
  });

  it.each(['none', SAVED])('pass on that the author saw %s', async (savedAt) => {
    const query = `?${new URLSearchParams({ savedAt })}`;
    for (const change of [forwardCaptions, deleteCaptions]) {
      const send = answering();
      await change(upload(6, query), GERMAN, session(send));
      expect(sent(send)[1]).toBe(`${API}${AT}/de${query}`);
    }
  });

  it('passes the optional timing warning only on the upload response', async () => {
    const warning = { ...LIST, warningLine: 2 };
    const send = answering(warning);
    expect(await forwardCaptions(upload(6), GERMAN, session(send))).toEqual({
      ok: true,
      data: warning,
    });
    expect(await listCaptions(VIDEO, session(send))).toEqual({ ok: true, data: LIST });
  });

  it.each(['?savedAt=yesterday', '?seen=none'])('refuse to pass on %s', async (query) => {
    const send = answering();
    for (const change of [forwardCaptions, deleteCaptions]) {
      expect(await change(upload(6, query), GERMAN, session(send))).toMatchObject({
        failure: { code: 'validation_failed' },
      });
    }
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [0, 'validation_failed'],
    [CAPTIONS_MAX_BYTES + 1, 'payload_too_large'],
  ])('refuse a file of %d bytes without asking the API', async (length, code) => {
    const send = answering();
    expect(await forwardCaptions(upload(length), GERMAN, session(send))).toMatchObject({
      failure: { code },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it.each<Record<string, string>>([
    { videoId: '../courses', language: 'de' },
    { videoId: VIDEO, language: '../..' },
    {},
  ])('make no address of %j', async (given) => {
    const send = answering();
    for (const ask of [
      forwardCaptions(upload(6), given, session(send)),
      deleteCaptions(upload(0), given, session(send)),
      readMyCaptions(given, session(send)),
    ]) {
      expect(await ask).toMatchObject({ failure: { code: 'validation_failed' } });
    }
    expect(send).not.toHaveBeenCalled();
  });
});
