// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as file } from '../me/certificates/[certificateId]/download/route';
import { POST as renewal } from '../me/courses/[courseId]/certificate/renewal/route';
import { GET as award } from '../me/courses/[courseId]/certificate/route';

const session = vi.hoisted(() => ({ token: 'synthetic' as string | null }));
vi.mock('../../_auth/session', () => ({
  apiBaseUrl: () => 'https://api.example.test',
  getAccessToken: () => session.token,
  isRenewalPending: () => false,
}));
vi.mock('../../_lms/open-lms', () => ({
  companyHeaders: () => ({ 'x-example-company': 'demo' }),
}));

const id = '4d122aae-c33a-4b8a-8b5e-347bbeb7aab1';
const send = vi.fn<typeof fetch>();
const request = (site = 'same-origin', method = 'GET') =>
  new Request('https://learn.example.test/learner-api/me/test', {
    headers: { 'sec-fetch-site': site, authorization: 'Bearer ignored' },
    method,
  });
const download = (certificateId = id, from = request()) =>
  file(from, { params: Promise.resolve({ certificateId }) });
const lookup = () => award(request(), { params: Promise.resolve({ courseId: id }) });
const pdf = '%PDF-1.7\nsynthetic\n%%EOF\n';
const fileResponse = (body: string) =>
  new Response(body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline',
      'x-private': 'omit',
    },
  });

beforeEach(() => {
  session.token = 'synthetic';
  send.mockReset();
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('renewing through the proxy', () => {
  const renew = (courseId = id, site = 'same-origin') =>
    renewal(request(site, 'POST'), { params: Promise.resolve({ courseId }) });

  it('begins it for the person signed in', async () => {
    const begun = {
      startedAt: '2027-01-05T09:00:00.000Z',
      certificateId: id,
      expiresOn: '2027-02-01',
    };
    send.mockResolvedValueOnce(Response.json(begun));
    const reply = await renew();
    expect(await reply.json()).toEqual(begun);
    expect(send).toHaveBeenCalledWith(
      `https://api.example.test/me/courses/${id}/certificate/renewal`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('passes on what a refusal names, and never its text', async () => {
    const details = [{ path: 'renewal.running', message: 'private details' }];
    const error = { code: 'conflict', message: 'private details', requestId: 'r-1', details };
    send.mockResolvedValueOnce(Response.json({ error }, { status: 409 }));
    const reply = await renew();
    expect(reply.status).toBe(409);
    const text = await reply.text();
    expect(JSON.parse(text)).toMatchObject({
      error: { code: 'conflict', paths: ['renewal.running'] },
    });
    expect(text).not.toContain('private details');
  });

  it('refuses another site and an address that is no course', async () => {
    expect((await renew(id, 'cross-site')).status).toBe(403);
    expect((await renew('../launch')).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('private certificate proxy', () => {
  it('uses only server session and company headers, and relays an attachment without caching', async () => {
    send.mockResolvedValueOnce(fileResponse(pdf));
    const reply = await download();
    expect(send).toHaveBeenCalledWith(
      `https://api.example.test/me/certificates/${id}/download`,
      expect.objectContaining({
        cache: 'no-store',
        headers: expect.objectContaining({
          authorization: 'Bearer synthetic',
          'x-example-company': 'demo',
        }),
      }),
    );
    expect(reply.status).toBe(200);
    expect(reply.headers.get('content-disposition')).toBe('attachment; filename=certificate.pdf');
    expect(reply.headers.get('content-type')).toBe('application/pdf');
    expect(reply.headers.get('cache-control')).toBe('private, no-store');
    expect(reply.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(reply.headers.get('x-content-type-options')).toBe('nosniff');
    expect(reply.headers.get('x-private')).toBeNull();
    expect(await reply.text()).toBe(pdf);
  });

  it('refuses anonymous, cross-site, malformed and HEAD requests without asking for a PDF', async () => {
    expect((await download(id, request('cross-site'))).status).toBe(403);
    expect((await download(id, request('same-origin', 'HEAD'))).status).toBe(405);
    expect((await download('../data-export')).status).toBe(404);
    session.token = null;
    expect((await download()).status).toBe(401);
    expect((await lookup()).status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps the normal no-award state quiet but refuses an unavailable file', async () => {
    send.mockImplementation(async () =>
      Response.json({ error: { code: 'not_found', message: 'private details' } }, { status: 404 }),
    );
    const response = await lookup();
    expect(response.status).toBe(200);
    expect(await response.json()).toBeNull();
    const denied = await download();
    expect(denied.status).toBe(404);
    expect(denied.headers.get('content-disposition')).toBeNull();
    expect(await denied.text()).not.toContain('private details');
  });

  it.each(['login', 'truncated', 'wrong header'])('rejects a %s response', async (kind) => {
    send.mockResolvedValueOnce(
      kind === 'login'
        ? new Response('<html/>')
        : fileResponse(kind === 'truncated' ? '%PDF-1.7' : 'data%%EOF'),
    );
    const answer = await download();
    expect(answer.status).toBe(500);
    expect(answer.headers.get('content-disposition')).toBeNull();
  });
});
