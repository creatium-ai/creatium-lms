// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import type { FailureCode } from '../../_api/call';
import { acceptPolicy, readPolicyText } from '../../_api/company-policies';
import { acceptPolicyAction, readPolicyAction } from '../accept-action';

vi.mock('../../_api/company-policies', () => ({ acceptPolicy: vi.fn(), readPolicyText: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const failed = (code: FailureCode, ...paths: string[]) => ({
  ok: false as const,
  failure: { code, status: 409, requestId: null, paths },
});
beforeEach(() => vi.clearAllMocks());

it('sends nothing that is not an id and a version', async () => {
  expect(await acceptPolicyAction('../me', 1)).toBe('failed');
  expect(await acceptPolicyAction(ID, 'x')).toBe('failed');
  expect(await readPolicyAction('../me')).toBeNull();
  expect(acceptPolicy).not.toHaveBeenCalled();
  expect(readPolicyText).not.toHaveBeenCalled();
});

it('tells a newer version from an answer that was not kept', async () => {
  const api = vi.mocked(acceptPolicy);
  api.mockResolvedValueOnce({ ok: true, data: null });
  expect(await acceptPolicyAction(ID, 1)).toBe('accepted');
  api.mockResolvedValueOnce(failed('conflict', 'body.version'));
  expect(await acceptPolicyAction(ID, 1)).toBe('changed');
  api.mockResolvedValueOnce(failed('not_found'));
  expect(await acceptPolicyAction(ID, 1)).toBe('changed');
  api.mockResolvedValueOnce(failed('conflict'));
  expect(await acceptPolicyAction(ID, 1)).toBe('failed');
  api.mockResolvedValueOnce(failed('unreachable'));
  expect(await acceptPolicyAction(ID, 1)).toBe('failed');
});
