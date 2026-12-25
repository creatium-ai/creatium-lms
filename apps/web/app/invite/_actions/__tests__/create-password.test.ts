// @vitest-environment node
import { INVITE_LIMITS } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendInvitePassword } from '../../../_api/invite-password';
import { joinInvite } from '../create-password';

vi.mock('../../../_api/invite-password', () => ({ sendInvitePassword: vi.fn() }));

const send = vi.mocked(sendInvitePassword);
// Built here so no scanner reads them as real secrets.
const LINK_PART = ['abc', 'DEF', '123'].join('-');
const TYPED = ['harbour', 'Quay', '2026'].join('-');
const logs = (['error', 'warn', 'info', 'log'] as const).map((level) =>
  vi.spyOn(console, level).mockImplementation(() => undefined),
);

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue({ kind: 'set' });
});
afterEach(() => logs.forEach((log) => log.mockClear()));

describe('joining from the page behind a link', () => {
  it('sends a good password on for the link, as typed', async () => {
    const typed = ` ${TYPED} `;
    expect(await joinInvite(LINK_PART, { name: ' Ana Silva ', password: typed })).toEqual({
      kind: 'set',
    });
    expect(send).toHaveBeenCalledWith(LINK_PART, { name: 'Ana Silva', password: typed });
  });

  it.each([
    ['left empty', { name: ' ', password: '' }],
    ['not text', { name: 7, password: 12345678 }],
    ['not there', undefined],
  ])('leaves out what is %s, and lets the API say if that will do', async (_what, typed) => {
    expect(await joinInvite(LINK_PART, typed)).toEqual({ kind: 'set' });
    expect(send).toHaveBeenCalledWith(LINK_PART, {});
  });

  it.each([
    ['short', 'a'.repeat(INVITE_LIMITS.passwordMin - 1)],
    ['long', 'a'.repeat(INVITE_LIMITS.passwordMax + 1)],
  ])('answers "%s" itself for a password the API would not take', async (problem, typed) => {
    expect(await joinInvite(LINK_PART, { password: typed })).toEqual({
      kind: 'invalid',
      problem,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('says the link is gone when what it was handed is not a link', async () => {
    expect(await joinInvite({ token: LINK_PART }, { password: TYPED })).toEqual({
      kind: 'link_gone',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: 'refused', message: 'Use at least one number.' }],
    [{ kind: 'link_gone' }],
    [{ kind: 'joined' }],
    [{ kind: 'has_password' }],
    [{ kind: 'no_account' }],
    [{ kind: 'wait' }],
    [{ kind: 'unavailable' }],
  ] as const)('passes on what the API said: %o', async (answer) => {
    send.mockResolvedValue(answer);
    expect(await joinInvite(LINK_PART, { password: TYPED })).toEqual(answer);
  });

  it('logs that somebody joined, and neither the password nor the link', async () => {
    await joinInvite(LINK_PART, { password: TYPED });
    await joinInvite(LINK_PART, { password: 'short' });
    const said = JSON.stringify(logs.map((log) => log.mock.calls));
    expect(said).toContain('joined with a password');
    expect(said).not.toContain(TYPED);
    expect(said).not.toContain(LINK_PART);
  });

  it('logs nothing when nobody joined', async () => {
    send.mockResolvedValue({ kind: 'has_password' });
    await joinInvite(LINK_PART, { password: TYPED });
    expect(logs.flatMap((log) => log.mock.calls)).toEqual([]);
  });
});
