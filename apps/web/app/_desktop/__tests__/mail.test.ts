import { beforeEach, expect, it, vi } from 'vitest';
import { callApi } from '../../_api/call';
import { canEmailLink } from '../mail';
import { release } from '../release';
import { sendDesktopLink } from '../send';

vi.mock('../../_api/call', () => ({ callApi: vi.fn() }));
vi.mock('../release', () => ({ release: vi.fn(() => ({ version: '1.0.0' })) }));
const call = vi.mocked(callApi);

beforeEach(() => {
  call.mockReset();
});

it('requires a signed release for both capability and the direct action', async () => {
  vi.mocked(release).mockReturnValueOnce(null).mockReturnValueOnce(null);
  expect(await canEmailLink(false)).toBe(false);
  expect(await sendDesktopLink(true)).toBe('failed');
  expect(await sendDesktopLink('https://wrong.example.test' as unknown as boolean)).toBe('failed');
  expect(call).not.toHaveBeenCalled();
});

it('selects only the requested permission and falls back to copying on API failure', async () => {
  call.mockResolvedValue({ ok: true, data: { admin: true, learner: false } });
  expect(await canEmailLink(false)).toBe(false);
  expect(await canEmailLink(true)).toBe(true);
  call.mockResolvedValue({
    ok: false,
    failure: { status: 0, code: 'unreachable', requestId: null },
  });
  expect(await canEmailLink(true)).toBe(false);
  expect(await sendDesktopLink(true)).toBe('failed');
});

it('sends only the page choice and reports actual delivery, failure or throttling', async () => {
  call.mockResolvedValueOnce({ ok: true, data: { sent: true } });
  expect(await sendDesktopLink(false)).toBe('sent');
  expect(call.mock.calls[0]?.[0]).toMatchObject({ path: '/me/desktop-link', method: 'POST' });
  expect(call.mock.calls[0]?.[0].body).toEqual({ admin: false });
  call.mockResolvedValueOnce({ ok: true, data: { sent: false } });
  expect(await sendDesktopLink(true)).toBe('failed');
  call.mockResolvedValueOnce({
    ok: false,
    failure: { status: 429, code: 'too_many_requests', requestId: null },
  });
  expect(await sendDesktopLink(true)).toBe('limited');
});
