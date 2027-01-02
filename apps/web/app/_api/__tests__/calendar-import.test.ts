// @vitest-environment node
import { CALENDAR_IMPORT_LIMITS } from '@open-lms/contracts';
import { expect, it, vi } from 'vitest';
import { forwardCalendarCheck, forwardCalendarImport } from '../calendar-import';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const FILE = 'BEGIN:VCALENDAR';
const DONE = { new: 1, changed: 0, gone: 0 };
const ASKED = { timeZone: 'Europe/Berlin', seen: 'a'.repeat(64), audience: '{"kind":"everyone"}' };

const answering = () => vi.fn(async () => new Response(JSON.stringify(DONE), { status: 200 }));
const session = (send: typeof fetch) => ({
  ...{ token: 'token-abc', baseUrl: 'http://api.test', fetch: send },
});
const upload = (query: Record<string, string>, length = FILE.length) =>
  new Request(`http://lms.test/x?${new URLSearchParams(query)}`, {
    method: 'PUT',
    body: FILE,
    headers: { 'content-length': String(length) },
  });

it('sends the file as a calendar, with what was seen and who it is for', async () => {
  const send = answering();
  const result = await forwardCalendarImport(upload({ ...ASKED, more: 'x' }), session(send));
  expect(result).toMatchObject({ ok: false, failure: { code: 'validation_failed' } });
  expect(send).not.toHaveBeenCalled();
  expect(await forwardCalendarImport(upload(ASKED), session(send))).toEqual({
    ...{ ok: true, data: DONE },
  });
  const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
  expect(new URL(url).pathname).toBe('/calendar-events/import');
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual(ASKED);
  expect(init.headers).toMatchObject({ 'content-type': 'text/calendar' });
});

it('refuses a wrong zone and a file that is too large without asking the API', async () => {
  const send = answering();
  const wrong = await forwardCalendarCheck(upload({ timeZone: 'Mars/Base' }), session(send));
  expect(wrong).toMatchObject({ failure: { code: 'validation_failed' } });
  const large = upload({ timeZone: 'UTC' }, CALENDAR_IMPORT_LIMITS.bytes + 1);
  expect(await forwardCalendarCheck(large, session(send))).toMatchObject({
    failure: { code: 'payload_too_large' },
  });
  expect(send).not.toHaveBeenCalled();
});
