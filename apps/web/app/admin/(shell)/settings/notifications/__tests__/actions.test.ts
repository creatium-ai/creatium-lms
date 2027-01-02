import { revalidatePath } from 'next/cache';
import { afterEach, expect, it, vi } from 'vitest';
import { callApi } from '../../../../../_api/call';
import { cancelAction, listAction, sendAction } from '../actions';
import { remindAction } from '../audience-actions';
import { blank, prepare, schedule, course } from '../draft';
import { momentOf, path } from '../copy';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/call', () => ({ callApi: vi.fn() }));
const api = vi.mocked(callApi);
const id = '11111111-1111-4111-8111-111111111111';
const title = 'Fire safety';
const message = 'Read this.';
const draft = { title, message, audience: { kind: 'everyone' } };
const admin = '/admin/notifications';
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('uses the local wall clock and separates course recipients from the linked course', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 30, 9));
  const selected = { title, id, published: true };
  const local = '2026-12-31T14:30';
  const sendAt = new Date(2026, 11, 31, 14, 30).toISOString();
  expect(momentOf(sendAt)).toMatch(/^Thursday,? 31 December at 2:30/);
  const values = { ...blank, title, message, later: true, local, course: selected };
  expect(prepare({ ...values, kind: course })).toEqual({
    question: `Schedule for people on Fire safety: ${momentOf(sendAt)}?`,
    body: { title, message, audience: { kind: course, id }, sendAt },
  });
  expect(prepare({ ...values, later: false })).toMatchObject({ body: draft });
  expect(schedule(local, Date.now() - 91 * 86400000)).toBeNull();
  expect(schedule('bad', Date.now())).toBeNull();
});

it('rejects missing choices, a past schedule and bad input before the API', async () => {
  const values = { ...blank, title, message };
  expect(prepare({ ...values, kind: course })).toBe('Choose a course.');
  expect(prepare({ ...values, linking: true })).toMatch(/Choose a course/);
  expect(prepare({ ...values, later: true, local: '2020-12-01T09:00' })).toMatch(/future/);
  expect(await sendAction({ ...draft, title: ' ' })).toEqual({ kind: 'invalid' });
  expect(await sendAction({ ...draft, sendAt: new Date(100000).toISOString() })).toEqual({
    kind: 'past',
  });
  expect(await cancelAction('../bad')).toBe(false);
  expect(api).not.toHaveBeenCalled();
});

it('passes on the positions of people the server refused', async () => {
  const paths = ['body.audience.ids.0'];
  const code = 'not_found';
  api.mockResolvedValue({ ok: false, failure: { code, status: 404, requestId: null, paths } });
  const audience = { kind: 'people', ids: [id] };
  expect(await sendAction({ ...draft, audience })).toEqual({ kind: code, paths });
});

it('reads the newest notifications without reloading the page, even after an outage', async () => {
  const page = { items: [], nextCursor: null };
  api
    .mockResolvedValueOnce({
      ok: false,
      failure: { code: 'unreachable', status: 0, requestId: null },
    })
    .mockResolvedValueOnce({ ok: true, data: page });
  expect(await listAction()).toBeNull();
  expect(await listAction()).toEqual(page);
  expect(api.mock.calls[1]?.[0]).toMatchObject({ method: 'GET', path: admin });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('refreshes the list if the API loses the reminder response', async () => {
  api.mockResolvedValue({
    ok: false,
    failure: { code: 'unreachable', status: 0, requestId: null },
  });
  expect(await remindAction(id)).toContain('Check the notification list');
  expect(revalidatePath).toHaveBeenCalledWith(path);
});

it('passes the current page cursor to the notification list', async () => {
  const cursor = 'page+2';
  api.mockResolvedValueOnce({ ok: true, data: { items: [], nextCursor: null } });
  await listAction(cursor);
  expect(api.mock.calls[0]?.[0]).toMatchObject({ path: admin, query: { cursor } });
});

it('reads the list again when a message went out before it was canceled', async () => {
  const failure = { code: 'not_found', status: 404, requestId: null } as const;
  api.mockResolvedValue({ ok: false, failure });
  expect(await cancelAction(id)).toBe(false);
  expect(revalidatePath).toHaveBeenCalledWith(path);
});

it('uses the daily limit code and refreshes the list only on success', async () => {
  api
    .mockResolvedValueOnce({
      ok: false,
      failure: { code: 'too_many_requests', status: 429, requestId: null },
    })
    .mockResolvedValueOnce({ ok: true, data: { state: 'scheduled' } })
    .mockResolvedValueOnce({ ok: true, data: null });
  expect(await sendAction(draft)).toEqual({ kind: 'limit' });
  expect(revalidatePath).not.toHaveBeenCalled();
  expect(await sendAction(draft)).toEqual({ kind: 'scheduled' });
  expect(api.mock.calls[1]?.[0]).toMatchObject({ method: 'POST', path: admin, body: draft });
  expect(await cancelAction(id)).toBe(true);
  expect(api.mock.calls[2]?.[0]).toMatchObject({ method: 'DELETE', path: admin + '/' + id });
  expect(revalidatePath).toHaveBeenCalledWith(path);
});
