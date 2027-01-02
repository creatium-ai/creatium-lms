import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../test/next-navigation';
import { refreshAfterChange } from '../../_update/old-page';
import { useChoice, type ChoiceWays } from '../use-choice';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_update/old-page', () => ({ refreshAfterChange: vi.fn() }));

const ways = { save: vi.fn<ChoiceWays['save']>(), read: vi.fn<ChoiceWays['read']>() };
async function choose() {
  const { result } = renderHook(() => useChoice('en', ways));
  await act(() => result.current.choose('es'));
  return { choice: result.current.choice, said: result.current.said };
}

beforeEach(() => {
  vi.resetAllMocks();
  resetNavigation('/settings');
});
afterEach(cleanup);

it('saves at once and draws the pages again', async () => {
  ways.save.mockResolvedValue({ choice: 'es' });
  expect(await choose()).toEqual({ choice: 'es', said: 'saved' });
  expect(refreshAfterChange).toHaveBeenCalledOnce();
});

it('goes back to what it was when it was refused', async () => {
  ways.save.mockResolvedValue('failed');
  expect(await choose()).toEqual({ choice: 'en', said: 'failed' });
  expect(refreshAfterChange).not.toHaveBeenCalled();
});

it.each([
  ['saved after all', { choice: 'es' }, { choice: 'es', said: 'saved' }],
  ['not saved', { choice: 'en' }, { choice: 'en', said: 'failed' }],
  ['unknown', null, { choice: 'es', said: 'unsure' }],
] as const)('reads again after no answer: %s', async (_what, now, shown) => {
  ways.save.mockRejectedValue(new TypeError('offline'));
  ways.read.mockResolvedValue(now);
  expect(await choose()).toEqual(shown);
});

it('sends nothing for what is chosen already', async () => {
  const { result } = renderHook(() => useChoice('es', ways));
  await act(() => result.current.choose('es'));
  expect(ways.save).not.toHaveBeenCalled();
});
