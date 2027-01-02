import type { AuditEvent, AuditParty } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anAuditEvent } from '../../../../../../../test/audit';
import { COURSE_ID } from '../../../../../../../test/courses';
import { aPerson, PERSON_ID } from '../../../../../../../test/people';
import { renderInTheme } from '../../../../../../../test/render';
import { findPeopleAction } from '../../../../people/_pick/actions';
import { toAuditRow } from '../../_copy/sentence';
import { NO_FILTERS, type AuditState } from '../../_state/address';
import type { AuditView } from '../../_state/load';
import { AuditScreen } from '../AuditScreen';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));

const NO_NAMES = { who: null, about: null, course: null };
const KNOWN = {
  units: { u1: 'Sales' },
  connections: { t1: '2026-10-14T14:20:00.000Z', t2: '2026-11-03T08:05:00.000Z' },
};
const recordsView = (
  records: AuditEvent[],
  changes: Partial<AuditState> = {},
  next: string | null = null,
  total?: number,
): AuditView => ({
  kind: 'records',
  state: { ...NO_FILTERS, ...changes },
  names: NO_NAMES,
  rows: records.map((record) => toAuditRow(record, KNOWN, ['people.read'])),
  next,
  total,
  recovered: false,
});
const show = (view: AuditView) => renderInTheme(<AuditScreen view={view} />);
const click = (element: HTMLElement) => userEvent.click(element);
const list = () => within(screen.getByRole('region', { name: 'Audit records' }));
const lastPush = (): URL => new URL(String(router.push.mock.lastCall?.[0]), 'http://page');

beforeEach(() => {
  vi.mocked(findPeopleAction).mockReset();
  Object.values(router).forEach((mock) => mock.mockReset());
});
afterEach(cleanup);

describe('the records', () => {
  it('promises that nobody can change or delete them', () => {
    show(recordsView([anAuditEvent()]));
    expect(screen.getByText('Records cannot be changed or deleted.')).toBeTruthy();
  });

  it('says which assistant a change was made through, and nothing for one made by hand', () => {
    show(recordsView([anAuditEvent({ action: 'course.created', via: 'claude' })]));
    expect(screen.getByText('· through Claude')).toBeTruthy();
    cleanup();
    show(recordsView([anAuditEvent({ action: 'course.created' })]));
    expect(screen.queryByText(/through/)).toBeNull();
  });

  it('names the team or division a role is in', () => {
    const details = { role: 'manager', unitId: 'u1' };
    show(recordsView([anAuditEvent({ action: 'unit.role_given', details })]));
    expect(list().getByRole('listitem').textContent).toContain('the Manager role in Sales');
    expect(list().getByRole('link', { name: 'Sales' })).toBeTruthy();
  });

  it('tells directory connections with no name apart by when they were made', () => {
    const connection = (id: string): AuditEvent['subject'] => ({
      type: 'scim_token',
      id,
      name: null,
      status: 'revoked',
    });
    const [first, second, third] = ['t1', 't2', 't3'].map(connection);
    const action = 'scim_token.revoked';
    const about = anAuditEvent({ id: 'r1', action, subject: first });
    const unread = anAuditEvent({ id: 'r3', action, subject: third });
    show(recordsView([about, anAuditEvent({ id: 'r2', actor: second }), unread]));
    const rows = list().getAllByRole('listitem');
    const said = rows.map((row) => row.textContent);
    expect(said[0]).toMatch(/the directory connection made 14 Oct.*disconnected/);
    expect(rows[0]?.querySelector('time[datetime="2026-10-14T14:20:00.000Z"]')).toBeTruthy();
    expect(said[1]).toMatch(/^Directory connection made 3 Nov/);
    expect(said[2]).toContain('a directory connection with no name');
  });

  it('draws a directory connection with no name as a sync, not as someone who is gone', () => {
    const by = (id: string, changes: Partial<AuditParty>): AuditEvent => {
      const actor: AuditParty = { type: 'scim_token', id, name: null, status: 'active' };
      return anAuditEvent({ id, actor: { ...actor, ...changes } });
    };
    const gone = by('t3', { type: 'person', status: 'deleted' });
    show(recordsView([by('t1', {}), by('t2', { status: 'revoked' }), gone]));
    const faces = list()
      .getAllByRole('listitem')
      .map((row) => row.firstElementChild);
    // Each has the small mark of what was changed; a connection has a picture as well.
    expect(faces.map((face) => face?.querySelectorAll('svg').length)).toEqual([2, 2, 1]);
    expect(faces.map((face) => face?.textContent)).toEqual(['', '', '']);
  });

  it('tells each record in one sentence, with links to people', () => {
    show(recordsView([anAuditEvent()]));
    const row = within(list().getByRole('listitem'));
    expect(row.getByRole('link', { name: 'Maria Santos' })).toBeTruthy();
    expect(row.getByRole('link', { name: 'Farid Haddad' }).getAttribute('href')).toBe(
      `/admin/people/${PERSON_ID}`,
    );
    expect(list().getByRole('listitem').textContent).toContain(
      'Maria Santos gave Farid Haddad the Creator role',
    );
  });

  it('says how someone who is gone stands today, without a dead link', () => {
    const subject = {
      type: 'person',
      id: PERSON_ID,
      name: 'Rosa Lind',
      status: 'removed',
    } as const;
    show(recordsView([anAuditEvent({ subject, action: 'person.updated', details: {} })]));
    expect(list().getByRole('listitem').textContent).toContain('removed by directory');
    expect(list().queryByRole('link', { name: 'Rosa Lind' })).toBeNull();
  });

  it('keeps the exact moment, and shows it on the reader\u2019s clock', () => {
    show(recordsView([anAuditEvent()]));
    const time = list().getByRole('time');
    expect(time.getAttribute('datetime')).toBe('2026-12-01T09:30:00.123456Z');
    expect(time.textContent).toMatch(/^\d\d:\d\d$/);
  });

  it('puts the records of each day under a heading, on the reader\u2019s clock', () => {
    const at = (day: number, hour: number): string => new Date(2025, 2, day, hour).toISOString();
    const records = [at(5, 9), at(5, 0), at(4, 23)].map((moment, index) =>
      anAuditEvent({ id: `r${index}`, at: moment }),
    );
    show(recordsView(records));
    const days = list().getAllByRole('heading', { level: 2 });
    expect(days.map((day) => day.textContent)).toEqual([
      expect.stringMatching(/^Wednesday,? 5 March 2025$/),
      expect.stringMatching(/^Tuesday,? 4 March 2025$/),
    ]);
    const [wednesday, tuesday] = days.map(({ textContent }) =>
      within(screen.getByRole('list', { name: textContent ?? '' })).getAllByRole('listitem'),
    );
    expect(wednesday).toHaveLength(2);
    expect(tuesday).toHaveLength(1);
  });

  it('says what the sentence leaves out behind it', () => {
    const details = { changed: ['displayName', 'email'] };
    show(recordsView([anAuditEvent({ action: 'person.updated', details })]));
    expect(list().getByRole('listitem').textContent).toContain(
      'changed the details of Farid Haddad \u00b7 Changed: name, email',
    );
  });

  it('says that one page is all there is', () => {
    show(recordsView([anAuditEvent()], {}, null, 1));
    const pages = screen.getByRole('navigation', { name: 'Pages of the audit log' });
    expect(pages.textContent).toBe('Showing 1 of 1');
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();
  });
});

describe('the pages', () => {
  const records = Array.from({ length: 25 }, (_, index) => anAuditEvent({ id: `r${index}` }));
  const pages = () => screen.getByRole('navigation', { name: 'Pages of the audit log' });

  it('says which records these are, of how many, and goes on from there', async () => {
    show(recordsView(records, { group: 'roles', size: 25 }, 'c2', 87));
    expect(pages().textContent).toContain('Showing 1\u201325 of 87');
    expect(pages().textContent).toContain('Page 1 of 4');
    await click(screen.getByRole('button', { name: 'Next page' }));
    expect(lastPush().search).toBe('?group=roles&after=c2&size=25&page=2');
  });

  it('goes to the first page when the way back is not known', async () => {
    const third = { group: 'roles', after: 'c3', page: 3, size: 25 } as const;
    show(recordsView(records, third, 'c4', 87));
    await click(screen.getByRole('button', { name: 'First page' }));
    expect(lastPush().search).toBe('?group=roles&size=25');
  });

  it('starts at the first page with another number of records', async () => {
    show(recordsView(records, { group: 'roles', after: 'c2', page: 2, size: 25 }, 'c3', 87));
    await click(screen.getByRole('combobox', { name: 'Rows per page' }));
    await click(screen.getByRole('option', { name: '100' }));
    expect(lastPush().search).toBe('?group=roles&size=100');
  });

  it('works when the records were not counted', async () => {
    show(recordsView(records, { after: 'c2', page: 2, size: 25 }, 'c3'));
    expect(pages().textContent).toMatch(/Showing 26\u201350(?! of)/);
    expect(pages().textContent).toMatch(/Page 2$/);
    expect(screen.getByRole('combobox', { name: 'Rows per page' })).toBeTruthy();
    await click(screen.getByRole('button', { name: 'Next page' }));
    expect(lastPush().search).toBe('?after=c3&size=25&page=3');
  });

  it('is as before for a link from before pages had numbers', async () => {
    show(recordsView(records, { group: 'roles', after: 'c1' }, 'c2', 87));
    expect(screen.getByText('25 records on this page')).toBeTruthy();
    await click(screen.getByRole('button', { name: 'Next' }));
    expect(lastPush().search).toBe('?group=roles&after=c2');
  });
});

describe('the filters', () => {
  it('lets the keyboard clear just the course and keeps the other filters', async () => {
    const view = recordsView([], { course: COURSE_ID, who: PERSON_ID, after: 'c2', page: 2 });
    show({ ...view, names: { ...NO_NAMES, course: 'First aid' } });
    expect(screen.queryByRole('button', { name: /^Changes made to/ })).toBeNull();
    const course = screen.getByRole('button', { name: 'Remove course filter for First aid' });
    course.focus();
    await userEvent.keyboard('{Enter}');
    expect(lastPush().search).toBe(`?who=${PERSON_ID}`);
  });

  it('starts again at the first page when a filter changes', async () => {
    show(recordsView([anAuditEvent()], { after: 'c1' }));
    await click(screen.getByRole('combobox', { name: /^Actions/ }));
    await click(screen.getByRole('option', { name: 'Roles' }));
    expect(lastPush().search).toBe('?group=roles');
  });

  it('narrows a group down to one action, and another group lets go of it', async () => {
    const { unmount } = show(recordsView([anAuditEvent()], { after: 'c1' }));
    expect(screen.queryByRole('combobox', { name: /^One kind of change/ })).toBeNull();
    unmount();
    show(recordsView([anAuditEvent()], { group: 'enrolment', after: 'c1' }));
    await click(screen.getByRole('combobox', { name: /^One kind of change/ }));
    await click(screen.getByRole('option', { name: 'Person enrolled' }));
    expect(lastPush().search).toBe('?group=enrolment&action=enrolment.added');
    await click(screen.getByRole('combobox', { name: /^Actions/ }));
    await click(screen.getByRole('option', { name: 'Roles' }));
    expect(lastPush().search).toBe('?group=roles');
  });

  it('offers the directory sync as the one who made the change', async () => {
    show(recordsView([anAuditEvent()]));
    await click(screen.getByRole('button', { name: /^Who made the change/ }));
    await click(await screen.findByRole('option', { name: 'Directory sync' }));
    expect(lastPush().search).toBe('?who=directory');
  });

  it('finds the person a change was made to', async () => {
    vi.mocked(findPeopleAction).mockResolvedValue({
      kind: 'found',
      items: [aPerson()],
      next: null,
    });
    show(recordsView([anAuditEvent()]));
    await click(screen.getByRole('button', { name: /^Changes made to/ }));
    expect(screen.queryByRole('option', { name: 'Directory sync' })).toBeNull();
    await userEvent.type(screen.getByRole('combobox', { name: 'Find a person' }), 'far');
    await click(await screen.findByRole('option', { name: /Farid Haddad/ }));
    expect(lastPush().search).toBe(`?about=${PERSON_ID}`);
  });

  it('can be cleared once one is set', () => {
    const { unmount } = show(recordsView([]));
    expect(screen.queryByRole('link', { name: 'Clear filters' })).toBeNull();
    unmount();
    show(recordsView([anAuditEvent()], { group: 'roles' }));
    expect(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href')).toBe(
      '/admin/settings/audit-log',
    );
  });
});

describe('a log with nothing to show', () => {
  it.each([
    [{}, 'Nothing recorded yet'],
    [{ group: 'roles' }, 'No records match'],
    [{ after: 'c9' }, 'No older records'],
  ] as const)('says why for %j', (changes, title) => {
    show(recordsView([], changes));
    expect(screen.getByText(title)).toBeTruthy();
  });

  it('offers the last seven days when the search was stopped, with the other filters kept', async () => {
    const state = { ...NO_FILTERS, group: 'roles' } as const;
    show({ kind: 'problem', state, names: NO_NAMES, problem: { kind: 'too_broad' } });
    expect(screen.getByText('That search takes too long')).toBeTruthy();
    await click(screen.getByRole('button', { name: 'Show the last 7 days' }));
    const { searchParams } = lastPush();
    expect(searchParams.get('group')).toBe('roles');
    const days =
      Date.parse(searchParams.get('to') ?? '') - Date.parse(searchParams.get('from') ?? '');
    expect(Math.round(days / 86_400_000)).toBe(7);
  });

  it('offers no shorter time when the stopped search was of a week already', () => {
    const week = { from: '2026-12-01T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' };
    show({
      kind: 'problem',
      state: { ...NO_FILTERS, ...week },
      names: NO_NAMES,
      problem: { kind: 'too_broad' },
    });
    expect(screen.getByText(/Choose one day, one kind of action, or one person/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show the last 7 days' })).toBeNull();
  });

  it('puts the keyboard on the records once the way out was used', async () => {
    const state = NO_FILTERS;
    const { rerender } = show({
      kind: 'problem',
      state,
      names: NO_NAMES,
      problem: { kind: 'too_broad' },
    });
    await click(screen.getByRole('button', { name: 'Show the last 7 days' }));
    rerender(<AuditScreen view={recordsView([anAuditEvent()])} />);
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Audit records' }));
  });

  it.each([
    [{ kind: 'forbidden' }, 'You can no longer see audit records'],
    [{ kind: 'unavailable', reason: 'network' }, 'We could not reach the server'],
    [{ kind: 'session' }, 'Your sign-in has changed'],
  ] as const)('says what is wrong for %j', (problem, title) => {
    show({ kind: 'problem', state: NO_FILTERS, names: NO_NAMES, problem });
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('gives support a reference when it has one', () => {
    const problem = { kind: 'error', requestId: 'ref-123' } as const;
    show({ kind: 'problem', state: NO_FILTERS, names: NO_NAMES, problem });
    expect(screen.getByText('ref-123')).toBeTruthy();
  });
});
