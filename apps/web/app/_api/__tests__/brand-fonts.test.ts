// @vitest-environment node
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LICENSE_HEADER } from '../../_brand/private-fonts';
import { learnerFont } from '../../learner-api/learner-route';
import { forwardFont, readFontFile, removeFontFile } from '../brand-fonts';

const id = '3419ebd4-06d2-4703-966c-f310fc6c8e91';
const version = '68bd1683-4f1b-4731-8de6-6449f4bf0cd4';
const path = 'https://school.test/learner-api/me/fonts/1';
const headers = { [COMPANY_HEADERS.page]: id, 'sec-fetch-site': 'same-origin' };
const responseHeaders = {
  'content-type': 'font/woff2',
  'content-length': '4',
  'x-brand-font-version': version,
};
const saved = () => new Response('wOF2', { headers: responseHeaders });
const send = vi.fn<typeof fetch>();
const context = {
  token: 'test',
  baseUrl: 'https://api.test',
  company: { [COMPANY_HEADERS.page]: id },
  fetch: send,
};
const read = (slot = '1', given: Record<string, string> = headers) =>
  readFontFile(new Request(path, { headers: given }), slot, context);

function put(license = 'true', length = '4') {
  return forwardFont(
    new Request(path, {
      method: 'PUT',
      body: 'wOF2',
      headers: { ...headers, [LICENSE_HEADER]: license, 'content-length': length },
    }),
    '1',
    context,
  );
}

beforeEach(() => {
  vi.stubEnv('LMS_COMPANY_FONT_LOCAL', 'true');
  send.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('company font web routes', () => {
  it('refuses other sites before a font read and preserves private binary metadata', async () => {
    const file = vi.fn((request: Request, slot: string) => readFontFile(request, slot, context));
    const handler = learnerFont(file);
    const params = Promise.resolve({ slot: '1' });
    const other = new Request(path, { headers: { ...headers, 'sec-fetch-site': 'cross-site' } });
    expect((await handler(other, { params })).status).toBe(403);
    expect(file).not.toHaveBeenCalled();
    send.mockResolvedValueOnce(saved());
    const response = await handler(new Request(path, { headers }), { params });
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('x-brand-font-size')).toBe('4');
    expect(response.headers.get('x-brand-font-version')).toBe(version);
    expect(await response.text()).toBe('wOF2');
  });
  it('only forwards a same-origin removal identifying the saved version', async () => {
    const remove = (values: Record<string, string>) =>
      removeFontFile(new Request(path, { method: 'DELETE', headers: values }), '1', context);
    const valid = { ...headers, 'x-brand-font-version': version };
    for (const invalid of [
      headers,
      { ...valid, 'sec-fetch-site': 'cross-site' },
      { ...valid, 'x-brand-font-version': 'broken' },
    ]) {
      expect(await remove(invalid)).toMatchObject({ ok: false });
    }
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValueOnce(Response.json({ version }));
    expect(await remove(valid)).toEqual({ ok: true, data: { version } });
    expect(send.mock.calls[0]?.[0]).toBe('https://api.test/admin/brand/fonts/1?version=' + version);
    expect(send.mock.calls[0]?.[1]?.method).toBe('DELETE');
  });
  it('uses the signed-in company and keeps the file private', async () => {
    send.mockResolvedValueOnce(saved());
    const response = await read();
    expect(response.headers.get('x-brand-font-size')).toBe('4');
    const [url, options] = send.mock.calls[0] ?? [];
    expect(url).toBe('https://api.test/me/brand/fonts/1');
    expect(options?.headers).toMatchObject({ [COMPANY_HEADERS.page]: id });
    expect(await response.text()).toBe('wOF2');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.has('access-control-allow-origin')).toBe(false);
  });
  it('refuses an unbound tab, cross-origin request and unknown slots before asking the server', async () => {
    expect((await read('1', {})).status).toBe(403);
    expect((await read('1', { ...headers, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await read('4')).status).toBe(403);
    expect((await read('../1')).status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });
  it('forwards a confirmed upload without accepting a filename or trusting supplied metadata', async () => {
    send.mockResolvedValueOnce(Response.json({ version }));
    expect(await put()).toEqual({ ok: true, data: { version } });
    expect(send.mock.calls[0]?.[0]).toBe('https://api.test/admin/brand/fonts/1?licensed=true');
    expect(send.mock.calls[0]?.[1]?.method).toBe('PUT');
    expect(send.mock.calls[0]?.[1]?.body).toBeInstanceOf(ArrayBuffer);
  });
  it('refuses an unconfirmed, oversized or mismatched body locally', async () => {
    for (const input of [
      put('false'),
      put('true', '2097153'),
      put('true', '3'),
      put('true', '5'),
    ]) {
      expect(await input).toMatchObject({ ok: false });
    }
    expect(send).not.toHaveBeenCalled();
  });
  it('rejects a non-font response, unexpected version and truncated data', async () => {
    const malformed: Record<string, string>[] = [
      { 'content-type': 'text/html' },
      { 'x-brand-font-version': 'wrong' },
      { 'content-length': '8' },
    ];
    for (const extra of malformed) {
      send.mockResolvedValueOnce(
        new Response('wOF2', { headers: { ...responseHeaders, ...extra } }),
      );
      expect((await read()).status).toBe(500);
    }
  });
  it('keeps both directions disabled on production builds', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect((await read()).status).toBe(404);
    expect(await put()).toMatchObject({ ok: false, failure: { status: 404 } });
    expect(send).not.toHaveBeenCalled();
  });
});
