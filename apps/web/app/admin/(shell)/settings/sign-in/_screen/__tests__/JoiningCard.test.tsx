import type { CompanyRegistration, WaitingToJoinList } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { FORM } from '../../_copy/joining';
import { JoiningCard } from '../JoiningCard';

const actions = vi.hoisted(() => ({ saveJoiningAction: vi.fn(), answerJoinAction: vi.fn() }));
vi.mock('../../_actions/actions', () => actions);
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);

const ON = FORM.on;
const OFF: CompanyRegistration = {
  ...{ enabled: false, needsApproval: true, domains: [], revision: 3, blocked: null },
  ownDomain: 'school.example',
};
const NOBODY: WaitingToJoinList = { items: [], total: 0 };
const ONE = {
  id: '11111111-1111-4111-8111-111111111101',
  email: 'lea@school.example',
  askedAt: '2026-12-28T09:00:00.000Z',
};

function open(settings: CompanyRegistration | null = OFF, waiting = NOBODY) {
  renderInTheme(<JoiningCard view={{ settings, waiting }} />);
  const row = screen.getByRole('button', { name: /^Joining by work email/ });
  if (row.getAttribute('aria-expanded') === 'false') {
    fireEvent.click(row);
  }
  return row;
}
const toggle = (name: string) => fireEvent.click(screen.getByRole('switch', { name: ON }));
const domains = (value: string) =>
  fireEvent.change(screen.getByLabelText('Email domains'), { target: { value } });
/** Said once to a screen reader, beside the notice that is seen. */
const told = (text: string) =>
  waitFor(() => expect(screen.getByRole('status').textContent).toBe(text));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  actions.saveJoiningAction.mockReset().mockResolvedValue({ kind: 'saved' });
  actions.answerJoinAction.mockReset().mockResolvedValue({ kind: 'approved', mail: 'sent' });
});
afterEach(cleanup);

describe('joining by work email', () => {
  it('saves the domains without the @, with the revision it saw', async () => {
    expect(open().textContent).toContain('Off');
    toggle(ON);
    domains('@school.example, team.school.example');
    press('Save');
    await told('Saved.');
    expect(actions.saveJoiningAction).toHaveBeenCalledExactlyOnceWith({
      ...{ enabled: true, needsApproval: true, revision: 3 },
      domains: ['school.example', 'team.school.example'],
    });
  });

  it('lets an admin stop approving only for the domain of their own address', async () => {
    open({ ...OFF, needsApproval: false });
    const approval = () => screen.getByRole<HTMLButtonElement>('switch', { name: FORM.approval });
    domains('school.example, other.example');
    expect([approval().disabled, approval().getAttribute('aria-checked')]).toEqual([true, 'true']);
    domains('@School.example');
    expect([approval().disabled, approval().getAttribute('aria-checked')]).toEqual([
      false,
      'false',
    ]);
    press('Save');
    await told('Saved.');
    const saved = actions.saveJoiningAction.mock.calls[0]?.[0];
    expect(saved).toMatchObject({ needsApproval: false });
  });

  it.each([
    ['', 'Add a domain first.'],
    ['gmail.com', /Public ones like gmail.com do not work/],
    ['lea@school.example', /Enter your own domains/],
  ])('does not send %j', async (typed, said) => {
    open();
    toggle(ON);
    domains(typed);
    press('Save');
    expect(await screen.findByText(said)).toBeTruthy();
    expect(actions.saveJoiningAction).not.toHaveBeenCalled();
  });

  it('cannot be turned on next to the company’s own sign-in, only off', () => {
    open({ ...OFF, blocked: 'own_sign_in' });
    expect(screen.getByRole<HTMLButtonElement>('switch', { name: ON }).disabled).toBe(true);
    cleanup();
    open({ ...OFF, enabled: true, domains: ['school.example'], blocked: 'own_sign_in' });
    expect(screen.getByRole<HTMLButtonElement>('switch', { name: ON }).disabled).toBe(false);
  });
});

describe('who waits', () => {
  it('is counted on the closed row, and can be let in', async () => {
    expect(open(OFF, { items: [ONE], total: 1 }).textContent).toContain('1 waiting');
    press(`Approve ${ONE.email}`);
    await told('Approved. They get an email.');
    expect(actions.answerJoinAction).toHaveBeenCalledExactlyOnceWith(ONE.id, true);
  });

  it('can be declined, and says when there is no place left', async () => {
    open(OFF, { items: [ONE], total: 1 });
    actions.answerJoinAction.mockResolvedValue({ kind: 'declined' });
    press(`Decline ${ONE.email}`);
    await waitFor(() => expect(actions.answerJoinAction).toHaveBeenCalledWith(ONE.id, false));
    await told('Declined.');
    const full = { kind: 'refused', reason: 'no_places', requestId: null };
    actions.answerJoinAction.mockResolvedValue(full);
    press(`Approve ${ONE.email}`);
    expect(await screen.findByText(/no place left/)).toBeTruthy();
  });

  it('says how many more there are than it shows', () => {
    open(OFF, { items: [ONE], total: 4 });
    expect(screen.getByText('And 3 more, who asked later.')).toBeTruthy();
  });
});
