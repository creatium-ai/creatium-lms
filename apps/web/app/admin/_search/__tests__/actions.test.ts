import { beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../test/me';
import { loadMe } from '../../../_api/me';
import { searchAction } from '../actions';
import { findEverywhere } from '../find';

vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../find', () => ({ findEverywhere: vi.fn() }));

beforeEach(() => vi.resetAllMocks());

it.each([{ kind: 'signed_out' } as const, signedInAs()])(
  'searches nothing for somebody the admin area is closed to: %j',
  async (me) => {
    vi.mocked(loadMe).mockResolvedValue(me);
    expect(await searchAction('sales')).toBeNull();
    expect(findEverywhere).not.toHaveBeenCalled();
  },
);

it('searches as the person who is signed in', async () => {
  const manager = signedInAs('manager');
  vi.mocked(loadMe).mockResolvedValue(manager);
  vi.mocked(findEverywhere).mockResolvedValue([]);
  expect(await searchAction('sales')).toEqual([]);
  expect(findEverywhere).toHaveBeenCalledWith(manager.kind === 'ok' && manager.me, 'sales');
});
