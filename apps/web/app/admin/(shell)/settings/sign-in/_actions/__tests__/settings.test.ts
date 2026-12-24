// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { saveSettings } from '../settings';
const api = vi.hoisted(() => vi.fn());
vi.mock('../../../../../../_api/call', () => ({ callApi: api }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const valid = {
  password: true,
  google: false,
  sso: false,
  emailCode: false,
  adminMfa: false,
  version: 0,
};
it('rejects protected fields and empty policies before sending', async () => {
  for (const input of [
    { ...valid, editable: true },
    { ...valid, password: false },
  ]) {
    expect(await saveSettings(input)).toEqual({ kind: 'invalid' });
  }
  expect(api).not.toHaveBeenCalled();
});
it.each([
  ['conflict', 409, 'conflict'],
  ['forbidden', 403, 'refused'],
  ['auth_unavailable', 503, 'failed'],
  ['validation_failed', 400, 'invalid'],
  ['precondition_failed', 412, 'verification'],
])('handles %s without leaking details', async (code, status, result) => {
  api.mockResolvedValueOnce({ ok: false, failure: { code, status, requestId: null } });
  expect(await saveSettings(valid)).toEqual({ kind: result });
  expect(api).toHaveBeenCalledWith(
    expect.objectContaining({ method: 'PATCH', body: valid, path: '/admin/sign-in-settings' }),
  );
});
