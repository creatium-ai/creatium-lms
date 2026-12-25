import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PERSON_ID } from '../../../../../../test/people';
import { cancelInviteAction, resendInviteAction } from '../../_actions/invite-actions';
import { useInviteActions, type Invitee } from '../useInviteActions';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/invite-actions', () => ({
  cancelInviteAction: vi.fn(),
  resendInviteAction: vi.fn(),
}));

const ANA: Invitee = { id: PERSON_ID, name: 'Ana', email: 'ana@example.org', invited: true };
const sent = { kind: 'resent', mail: 'sent', link: null, nextResendAt: null } as never;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

/** A hook on which one invite has been sent again, so it has something to say. */
async function saidOnce() {
  vi.mocked(resendInviteAction).mockResolvedValueOnce(sent);
  const hook = renderHook(() => useInviteActions());
  await act(() => hook.result.current.resend(ANA));
  expect(hook.result.current.said?.tone).toBe('done');
  return hook;
}

describe('what was said about the last invite', () => {
  it('goes when the next one ends in a link to pass on', async () => {
    const { result } = await saidOnce();
    const link = { kind: 'resent', mail: 'not_configured', link: 'https://lms.test/i/1' };
    vi.mocked(resendInviteAction).mockResolvedValue(link as never);
    await act(() => result.current.resend(ANA));
    expect(result.current.link).not.toBeNull();
    expect(result.current.said).toBeNull();
  });

  it('goes as soon as the next action is on its way', async () => {
    const { result } = await saidOnce();
    vi.mocked(cancelInviteAction).mockReturnValue(new Promise(() => {}));
    act(() => result.current.askCancel(ANA));
    act(() => void result.current.cancel());
    expect(result.current.said).toBeNull();
  });
});
