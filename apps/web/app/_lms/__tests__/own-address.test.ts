import { afterEach, expect, it, vi } from 'vitest';
import { readMyLms } from '../../_api/my-lms';
import { ownAddress } from '../own-address';

vi.mock('../../_api/my-lms', () => ({ readMyLms: vi.fn() }));

const items = [
  { slug: 'pine', open: false },
  { slug: 'birch', open: true },
];
const answer = (value: unknown) => vi.mocked(readMyLms).mockResolvedValue(value as never);
afterEach(() => vi.unstubAllEnvs());

it('is the address of the LMS that is open', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  answer({ ok: true, data: { items } });
  expect(await ownAddress()).toBe('birch');
});

it('is nothing where the list does not come, or the company has no address', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  answer({ ok: false });
  expect(await ownAddress()).toBeNull();
  answer({ ok: true, data: { items: [{ slug: null, open: true }] } });
  expect(await ownAddress()).toBeNull();
});

it('is not asked for where companies have no addresses', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  vi.mocked(readMyLms).mockClear();
  expect(await ownAddress()).toBeNull();
  expect(readMyLms).not.toHaveBeenCalled();
});
