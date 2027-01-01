// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { readOpenPolicy } from '../../_api/company-policies';
import { forgetClear, openPolicy } from '../open-policy';

vi.mock('../../_api/company-policies', () => ({ readOpenPolicy: vi.fn() }));

const api = vi.mocked(readOpenPolicy);
const ME = personWith();
const POLICY = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Rules',
  version: 1,
  content: { kind: 'text' as const, text: 'Be kind.' },
};
const nothing = { ok: true as const, data: { policy: null, left: 0 } };
const one = { ok: true as const, data: { policy: POLICY, left: 1 } };
const down = {
  ok: false as const,
  failure: { code: 'unreachable' as const, status: 0, requestId: null },
};

beforeEach(() => {
  vi.useFakeTimers();
  forgetClear();
  api.mockReset();
});
afterEach(() => vi.useRealTimers());

it('is what the API says is next', async () => {
  api.mockResolvedValue(one);
  expect(await openPolicy(ME)).toEqual({ ...POLICY, left: 1 });
});

describe('how often the API is asked', () => {
  it('is once a minute for someone with nothing to accept', async () => {
    api.mockResolvedValue(nothing);
    for (let page = 0; page < 5; page++) {
      expect(await openPolicy(ME)).toBeNull();
    }
    expect(api).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_001);
    api.mockResolvedValue(one);
    expect(await openPolicy(ME)).toMatchObject({ id: POLICY.id });
  });

  it('is again for each page while something is open, so an accepted one goes at once', async () => {
    api.mockResolvedValueOnce(one).mockResolvedValueOnce(nothing);
    expect(await openPolicy(ME)).not.toBeNull();
    expect(await openPolicy(ME)).toBeNull();
  });

  it('is for each person and each company', async () => {
    api.mockResolvedValue(nothing);
    await openPolicy(ME);
    await openPolicy({ ...ME, id: 'another' });
    await openPolicy({ ...ME, organisationId: 'another' });
    expect(api).toHaveBeenCalledTimes(3);
  });
});

describe('policies that cannot be read', () => {
  it('let the person in, and the API is left alone for ten seconds', async () => {
    api.mockResolvedValue(down);
    expect(await openPolicy(ME)).toBeNull();
    expect(await openPolicy(ME)).toBeNull();
    expect(api).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_001);
    api.mockResolvedValue(one);
    expect(await openPolicy(ME)).not.toBeNull();
  });

  it('let the person in after an error nobody expected', async () => {
    api.mockRejectedValue(new Error('no session'));
    expect(await openPolicy(ME)).toBeNull();
  });
});
