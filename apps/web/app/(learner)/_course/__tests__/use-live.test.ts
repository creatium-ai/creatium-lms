import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../test/next-navigation';
import type { ClientResult } from '../../_client/learner-api';
import { useLive } from '../use-live';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});

const ended: ClientResult<string> = {
  ok: false,
  failure: { code: 'access_ended', status: 403, requestId: null },
};
const read = vi.fn<() => Promise<ClientResult<string>>>();
const live = () => renderHook(() => useLive('in progress', read, (state) => state)).result;

beforeEach(() => {
  resetNavigation();
  read.mockReset();
});
afterEach(() => vi.restoreAllMocks());

/** Asks for a read whose answer comes later, and gives the way to let it come. */
async function askedNow(result: ReturnType<typeof live>) {
  let come: (answer: ClientResult<string>) => void = () => undefined;
  read.mockReturnValueOnce(new Promise((resolve) => (come = resolve)));
  await act(async () => void result.current.refresh());
  return (answer: ClientResult<string>) => act(async () => come(answer));
}

describe('what is on screen, when answers cross', () => {
  it('keeps a finish that came after the question', async () => {
    const result = live();
    const come = await askedNow(result);
    act(() => result.current.change(() => 'completed'));
    await come({ ok: true, data: 'in progress' });
    expect(result.current.now).toBe('completed');
  });

  it('keeps the answer to the later of two questions', async () => {
    const result = live();
    const first = await askedNow(result);
    const second = await askedNow(result);
    await second({ ok: true, data: 'completed' });
    await first({ ok: true, data: 'in progress' });
    expect(result.current.now).toBe('completed');
  });

  it('shows a finish that was taken back since, at the next read', async () => {
    const result = live();
    act(() => result.current.change(() => 'completed'));
    const come = await askedNow(result);
    await come({ ok: true, data: 'in progress' });
    expect(result.current.now).toBe('in progress');
  });

  it('says that the access has ended since, at the next read', async () => {
    const result = live();
    act(() => result.current.change(() => 'completed'));
    const come = await askedNow(result);
    await come(ended);
    expect(result.current.midway?.kind).toBe('access_ended');
  });
});
