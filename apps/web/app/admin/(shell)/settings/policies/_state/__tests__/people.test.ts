// @vitest-environment node
import type { CompanyPolicy } from '@open-lms/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import { fetchPolicyPeople } from '../../../../../../_api/company-policies';
import { loadPeopleOf } from '../people';

vi.mock('../../../../../../_api/company-policies', () => ({ fetchPolicyPeople: vi.fn() }));

const api = vi.mocked(fetchPolicyPeople);
const POLICY = {
  ...{ id: '11111111-1111-4111-8111-111111111111', version: 1, mustAccept: true },
  ...{ stoppedAt: null, accepted: 0 },
} as CompanyPolicy;
const STOPPED = { stoppedAt: '2027-01-01T10:00:00.000Z' };

beforeEach(() => {
  api.mockReset().mockResolvedValue({ ok: true, data: { items: [], nextCursor: null, total: 0 } });
});

it('shows everybody while people are asked, or the part that is chosen', async () => {
  await loadPeopleOf(POLICY, {});
  await loadPeopleOf(POLICY, { show: 'no' });
  expect(api.mock.calls.map(([, { accepted }]) => accepted)).toEqual([undefined, 'no']);
});

it.each([
  ['is to read only', { mustAccept: false }],
  ['is no longer used', STOPPED],
])('shows only who accepted one that %s', async (_what, more) => {
  await loadPeopleOf({ ...POLICY, ...more, accepted: 3 }, { show: 'no' });
  expect(api).toHaveBeenCalledWith(POLICY.id, { accepted: 'yes', cursor: undefined });
});

it('still asks for one no longer used when nobody here accepted it: they may have left', async () => {
  await loadPeopleOf({ ...POLICY, ...STOPPED }, {});
  expect(api).toHaveBeenCalledWith(POLICY.id, { accepted: 'yes', cursor: undefined });
});

it.each([
  ['a draft', { version: 0 }],
  ['one to read only that nobody accepted', { mustAccept: false }],
])('shows nobody for %s', async (_what, more) => {
  expect(await loadPeopleOf({ ...POLICY, ...more }, {})).toBeNull();
  expect(api).not.toHaveBeenCalled();
});
