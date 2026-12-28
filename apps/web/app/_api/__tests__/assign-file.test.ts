// @vitest-environment node
import { ASSIGN_FILE_LIMITS } from '@open-lms/contracts';
import { describe, expect, it, vi } from 'vitest';
import { forwardAssign, forwardAssignCheck } from '../assign-file';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const API = 'http://api.test';
const FILE = 'email,course\nana@example.com,Fire safety\n';
const SEEN = 'a'.repeat(128);
const CHECK = {
  encoding: 'utf-8',
  ignoredColumns: [],
  counts: { new: 0, returns: 0, also: 0, existing: 0, refused: 0 },
  daysNotUsed: 0,
  courseEmails: false,
  rows: [],
  rowsLeftOut: 0,
};
const SAVED = { assigned: 1, returned: 0, also: 0, existing: 0, leftOut: 0 };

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

describe('passing a file of assignments on to the API', () => {
  it('sends the file to be checked as it is', async () => {
    const send = answering(200, CHECK);
    expect(await forwardAssignCheck(upload(), session(send))).toEqual({ ok: true, data: CHECK });
    expect(sent(send)).toEqual({
      ...{ url: `${API}/enrolments/spreadsheet/check`, method: 'POST', body: FILE },
    });
  });

  it('sends it to be saved with the key of the check, and nothing else', async () => {
    const send = answering(200, SAVED);
    const answer = await forwardAssign(upload(`?seen=${SEEN}&more=1`), session(send));
    expect(answer).toEqual({ ok: true, data: SAVED });
    expect(sent(send).url).toBe(`${API}/enrolments/spreadsheet?seen=${SEEN}`);
  });

  it.each(['', '?seen=mine'])('asks nothing of the API without that key (%s)', async (query) => {
    const send = answering(200, SAVED);
    expect(await forwardAssign(upload(query), session(send))).toMatchObject({
      failure: { code: 'validation_failed', status: 400 },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('does not read a file that is larger than the API takes', async () => {
    const send = answering(200, CHECK);
    const large = upload('', ASSIGN_FILE_LIMITS.bytes + 1);
    expect(await forwardAssignCheck(large, session(send))).toMatchObject({
      failure: { code: 'payload_too_large', status: 413 },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
