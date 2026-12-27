// @vitest-environment node
import { SPREADSHEET_LIMITS } from '@open-lms/contracts';
import { describe, expect, it, vi } from 'vitest';
import { forwardCourses, forwardCoursesCheck } from '../course-spreadsheet';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const API = 'http://api.test';
const FILE = 'course,lesson,address\nSafety,Exits,https://example.com/exits\n';
const SEND = '6f1c2a34-0b5d-4e6f-8a7b-9c0d1e2f3a4b';
const SEEN = 'a'.repeat(64);
const CHECK = {
  encoding: 'utf-8',
  ignoredColumns: [],
  courses: [{ title: 'Safety', modules: 1, lessons: 1, exists: false }],
  faults: [],
  faultsLeftOut: 0,
  checked: { send: SEND, seen: SEEN },
};

const answering = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));
const session = (send: typeof fetch) => ({ token: 'token-abc', baseUrl: API, fetch: send });
const upload = (query = '', length = FILE.length) =>
  new Request(`http://lms.test/x${query}`, {
    method: 'PUT',
    body: FILE,
    headers: { 'content-length': String(length) },
  });
const sent = (send: ReturnType<typeof answering>) => {
  const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
  return { url, method: init.method, body: new TextDecoder().decode(init.body as ArrayBuffer) };
};

describe('passing a file of courses on to the API', () => {
  it('sends the file to be checked as it is', async () => {
    const send = answering(200, CHECK);
    expect(await forwardCoursesCheck(upload(), session(send))).toEqual({ ok: true, data: CHECK });
    expect(sent(send)).toEqual({
      url: `${API}/courses/spreadsheet/check`,
      method: 'POST',
      body: FILE,
    });
  });

  it('sends it to be imported with what the check gave, and nothing else', async () => {
    const made = { outcome: 'made', courses: 1 };
    const send = answering(200, made);
    const query = `?send=${SEND}&seen=${SEEN}&publish=true`;
    expect(await forwardCourses(upload(query), session(send))).toEqual({ ok: true, data: made });
    expect(sent(send)).toMatchObject({
      url: `${API}/courses/spreadsheet?send=${SEND}&seen=${SEEN}`,
      body: FILE,
    });
  });

  it.each(['', `?send=${SEND}`, `?send=mine&seen=${SEEN}`])(
    'asks nothing of the API without what the check gave (%s)',
    async (query) => {
      const send = answering(200, {});
      const refused = { failure: { code: 'validation_failed', status: 400 } };
      expect(await forwardCourses(upload(query), session(send))).toMatchObject(refused);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('does not read a file that is larger than the API takes', async () => {
    const send = answering(200, CHECK);
    const large = upload('', SPREADSHEET_LIMITS.bytes + 1);
    expect(await forwardCoursesCheck(large, session(send))).toMatchObject({
      failure: { code: 'payload_too_large', status: 413 },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
