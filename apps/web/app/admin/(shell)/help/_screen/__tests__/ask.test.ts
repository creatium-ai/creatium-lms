// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { request, resetRequest } from '../../../../../../test/next-headers';
import { ACCESS_TOKEN_COOKIE } from '../../../../../_auth/session';
import { runAsk } from '../ask';
import { toRow } from '../view';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock(
  'next/headers',
  async () => (await import('../../../../../../test/next-headers')).headersMock,
);

const typed = { subject: 'A course will not open', message: 'It stays white.' };
const saved = {
  id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a03',
  subject: typed.subject,
  createdAt: new Date().toISOString(),
  sent: true,
};

function answer(body: unknown, status = 201) {
  const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json(body, { status }));
  vi.stubGlobal('fetch', send);
  return send;
}
const refuse = (code: string, status: number) => answer({ error: { code } }, status);

beforeEach(() => {
  resetRequest();
  request.cookies[ACCESS_TOKEN_COOKIE] = 'test-session';
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('sends the two fields and nothing else', async () => {
  const send = answer({ request: saved });
  const row = { id: saved.id, subject: saved.subject, when: 'Today', sent: true };
  expect(await runAsk(typed)).toEqual({ kind: 'saved', request: row });
  const [url, init] = send.mock.calls[0] ?? [];
  expect(url).toBe('https://api.example.org/admin/support/requests');
  expect(JSON.parse(String(init?.body))).toEqual(typed);
});

it('passes on where to write when the email did not go out', async () => {
  answer({ request: { ...saved, sent: false }, writeTo: 'help@example.com' });
  expect(await runAsk(typed)).toMatchObject({
    request: { sent: false },
    writeTo: 'help@example.com',
  });
});

it('names an empty field without asking the API', async () => {
  const send = answer({});
  expect(await runAsk({ ...typed, message: ' ' })).toEqual({
    kind: 'invalid',
    fields: ['message'],
  });
  expect(send).not.toHaveBeenCalled();
});

it.each([
  ['too_many_requests', 429, 'too_many'],
  ['forbidden', 403, 'refused'],
  ['conflict', 409, 'no_mail'],
  ['internal', 500, 'failed'],
])('says why for %s', async (code, status, kind) => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  refuse(code, status);
  expect(await runAsk(typed)).toEqual({ kind });
});

it.each([
  ['2026-12-25T01:00:00Z', 'Today'],
  ['2026-12-18T10:00:00Z', 'Dec 18'],
  ['2025-12-18T10:00:00Z', 'Dec 18, 2025'],
])('shows %s as "%s"', (createdAt, when) => {
  expect(toRow({ ...saved, createdAt }, new Date('2026-12-25T12:00:00Z')).when).toBe(when);
});
