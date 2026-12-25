import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NO_FACTS } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import { ListResults } from '../ListResults';
import type { PersonRow } from '../load';

const PRIYA: PersonRow = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'Priya Raman',
  email: 'priya.raman@example.org',
  status: 'active',
  roles: [],
  invite: null,
  ...NO_FACTS,
};
const SENT = { text: 'Invited 3 days ago', exact: 'Sent 18 Dec 2026', problem: false };
const EXPIRED = { text: 'Invite expired', exact: 'Link ran out 17 Dec 2026', problem: true };
const WAITING = { ...PRIYA, status: 'invited' as const };

const show = (...people: PersonRow[]) =>
  renderInTheme(<ListResults people={people} picked={null} busy={false} />);
const cells = () => within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell');
const cell = (at: number) => cells()[at]?.textContent;
const ROLE = 1;
const TEAM = 2;
const ACTIVE = 3;
/** What a phone shows, and what a screen reader hears there. The width hides it here. */
const onPhone = () => screen.getByRole('link', { hidden: true, name: /Learner|Admin|Creator/ });

afterEach(cleanup);

describe('the team', () => {
  it.each([
    [[], 0, 'No team'],
    [['Sales'], 0, 'Sales'],
    [['Finance', 'Sales', 'Support'], 2, 'Finance, Sales, Support and 2 more'],
  ])('%j and %d more reads as %s', (names, more, text) => {
    show({ ...PRIYA, teams: { names, more } });
    expect(cell(TEAM)).toBe(text);
  });
});

describe('when a person was last active', () => {
  it('is the day, with the exact time for machines', () => {
    const lastActive = { at: new Date().toISOString(), day: 'Today' };
    show({ ...PRIYA, learning: { lastActive } });
    expect(cell(ACTIVE)).toBe('Today');
    expect(cells()[ACTIVE]?.querySelector('time')?.dateTime).toBe(lastActive.at);
  });

  it('is never for a person who has not opened a course', () => {
    show(PRIYA);
    expect(cell(ACTIVE)).toBe('Never');
  });

  it('gives way to why a person cannot learn now', () => {
    show({ ...WAITING, invite: SENT });
    expect(cell(ACTIVE)).toBe('Invited 3 days ago');
    expect(screen.getByText('Invited 3 days ago').getAttribute('title')).toBe(SENT.exact);
    cleanup();
    show({ ...PRIYA, status: 'deactivated' });
    expect(cell(ACTIVE)).toBe('Deactivated');
  });

  it('is only the status for a viewer who may not see how people learn', () => {
    show({ ...PRIYA, learning: null });
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeTruthy();
    expect(cell(ACTIVE)).toBe('Active');
  });
});

describe('the role', () => {
  it('is learner for a person who holds none', () => {
    show(PRIYA);
    expect(cell(ROLE)).toBe('Learner');
  });

  it('is the first of several with a count, and a screen reader hears each', () => {
    show({ ...PRIYA, roles: ['admin', 'author'] });
    expect(screen.getAllByText('Admin +1')[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(onPhone().textContent).toContain('Admin, Creator');
  });

  it('counts the two admin roles as the one they are shown as', () => {
    show({ ...PRIYA, roles: ['it_admin', 'admin'] });
    expect(cell(ROLE)).toBe('Admin');
  });
});

describe('a row on a phone', () => {
  it('is a name and the role, and opens the person', () => {
    show(PRIYA);
    expect(onPhone().textContent).toBe('Priya RamanLearner');
    expect(onPhone().getAttribute('href')).toBe(`/admin/people/${PRIYA.id}`);
  });

  it.each<[string, PersonRow]>([
    ['Invited', { ...WAITING, invite: SENT }],
    ['Invite expired', { ...WAITING, invite: EXPIRED }],
    ['No invite', WAITING],
    ['Deactivated', { ...PRIYA, status: 'deactivated' }],
  ])('says %s in place of the role, which a screen reader still hears', (word, person) => {
    show(person);
    expect(onPhone().textContent).toBe(`Priya Raman${word}, Learner`);
  });
});
