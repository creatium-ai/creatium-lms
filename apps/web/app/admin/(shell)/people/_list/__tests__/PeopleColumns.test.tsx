import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_FACTS } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { ListResults } from '../ListResults';
import type { Learning, PersonRow } from '../load';

vi.mock('../../_actions/invite-actions', () => ({
  resendInviteAction: vi.fn(),
  cancelInviteAction: vi.fn(),
}));

const PRIYA: PersonRow = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'Priya Raman',
  email: 'priya.raman@example.org',
  status: 'active',
  roles: [],
  invitable: false,
  invite: null,
  ...NO_FACTS,
};
const show = (...people: PersonRow[]) =>
  renderInTheme(<ListResults people={people} busy={false} invites={null} />);
const row = () => screen.getByRole('listitem');
const facts = () =>
  row()
    .textContent?.replace(/^.*@example\.org/, '')
    .replace(/Learner$/, '');
const justNow = () => ({ at: new Date().toISOString(), day: 'Today' });
const learning = (changes: Partial<Learning>): Pick<PersonRow, 'learning'> => ({
  learning: { ...NO_FACTS.learning, ...changes },
});

afterEach(cleanup);

describe('the team', () => {
  it.each([
    [['Sales'], 0, 'Sales'],
    [['Sales', 'Support'], 0, 'Sales, Support'],
    [['Finance', 'Sales', 'Support'], 2, 'Finance, Sales, Support and 2 more'],
  ])('%j and %d more reads as %s', (names, more, text) => {
    show({ ...PRIYA, teams: { names, more } });
    expect(facts()).toBe(`${text}No courses`);
  });

  it('is left out when there is none', () => {
    show(PRIYA);
    expect(facts()).toBe('No courses');
  });
});

describe('how a person is doing', () => {
  it('is one short line: courses done, then the day, with the exact time for machines', () => {
    const lastActive = justNow();
    show({ ...PRIYA, ...learning({ given: 4, done: 3, lastActive }) });
    expect(facts()).toBe('3 of 4 courses done, active today');
    expect(row().querySelector('time')?.dateTime).toBe(lastActive.at);
  });

  it('says a person who never opened a course has not started', () => {
    show({ ...PRIYA, ...learning({ given: 4, done: 0 }) });
    expect(facts()).toBe('0 of 4 courses done, not started');
  });

  it('keeps the day for a person whose courses were taken away', () => {
    show({ ...PRIYA, ...learning({ lastActive: justNow() }) });
    expect(facts()).toBe('Active today');
  });

  it('is only the status for a viewer who may not see how people learn', () => {
    show({ ...PRIYA, learning: null });
    expect(facts()).toBe('Active');
  });

  it('gives way to the invite of a person who has yet to sign in', () => {
    const invite = { text: 'Invited 3 days ago', exact: 'Sent 18 Dec 2026', problem: false };
    show({ ...PRIYA, status: 'invited', invitable: true, invite });
    expect(facts()).toMatch(/^Added · Invited 3 days ago/);
  });

  it('still says how many courses are done of who cannot learn now', () => {
    const invite = { text: 'Invited 3 days ago', exact: 'Sent 18 Dec 2026', problem: false };
    const some = learning({ given: 4, done: 3 });
    show({ ...PRIYA, status: 'invited', invite, ...some });
    expect(facts()).toMatch(/^Added · Invited 3 days ago.* · 3 of 4 courses done$/);
    cleanup();
    show({ ...PRIYA, status: 'deactivated', ...some });
    expect(facts()).toBe('Deactivated, 3 of 4 courses done');
  });

  it('comes after the status of a person who was deactivated', () => {
    show({ ...PRIYA, status: 'deactivated', ...learning({ lastActive: justNow() }) });
    expect(facts()).toBe('Deactivated, last active today');
  });
});

describe('the roles', () => {
  it('are a pill each', () => {
    show({ ...PRIYA, roles: ['admin', 'author'] });
    expect(within(row()).getByText('Admin')).toBeTruthy();
    expect(within(row()).getByText('Creator')).toBeTruthy();
  });
});
