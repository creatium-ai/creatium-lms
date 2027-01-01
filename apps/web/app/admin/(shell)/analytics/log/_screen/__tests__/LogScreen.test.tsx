import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { renderInTheme } from '../../../../../../../test/render';
import { NO_FILTERS, type LogState } from '../../_state/address';
import type { LogView } from '../../_state/load';
import { findReportCourses } from '../courses-action';
import { LogScreen } from '../LogScreen';
import type { LogRow } from '../sentence';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../../../people/_pick/actions', () => ({ findPeopleAction: vi.fn() }));
vi.mock('../courses-action', () => ({ findReportCourses: vi.fn() }));

const ROW: LogRow = {
  id: 'e1',
  at: '2026-12-01T09:00:00.000001Z',
  who: 'Ada Lind',
  whoHref: '/admin/people/1',
  did: 'completed',
  lesson: 'Burns',
  course: 'First aid',
  courseHref: '/admin/analytics/1',
};
const NO_NAMES = { person: null, course: null };
const view = (rows: LogRow[], changes: Partial<LogState> = {}): LogView => ({
  kind: 'records',
  state: { ...NO_FILTERS, ...changes },
  names: NO_NAMES,
  rows,
  next: null,
  recovered: false,
});
const show = (given: LogView) => renderInTheme(<LogScreen view={given} />);
const click = (element: HTMLElement) => userEvent.click(element);
const lastPush = (): URL => new URL(String(router.push.mock.lastCall?.[0]), 'http://page');

beforeEach(() => {
  Object.values(router).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('the learning log', () => {
  it('says who did what, and where', () => {
    show(view([ROW, { ...ROW, id: 'e2', did: 'completed the course', lesson: null }]));
    const list = within(screen.getByRole('region', { name: 'Learning steps' }));
    const [lesson, course] = list.getAllByRole('listitem');
    expect(lesson?.textContent).toContain('Ada Lind completed Burns in First aid');
    expect(course?.textContent).toContain('Ada Lind completed the course First aid');
    expect(screen.getByRole('link', { name: 'Analytics' }).getAttribute('href')).toBe(
      '/admin/analytics',
    );
  });

  it('starts at the first page when a filter changes', async () => {
    show(view([ROW], { after: 'c1' }));
    await click(screen.getByRole('combobox', { name: /^What they did/ }));
    await click(screen.getByRole('option', { name: 'Completed a course' }));
    expect(lastPush().search).toBe('?kind=course_completed');
  });

  it('finds a course', async () => {
    vi.mocked(findReportCourses).mockResolvedValue({
      kind: 'found',
      items: [{ id: COURSE_ID, title: 'First aid' }],
      next: null,
    });
    show(view([ROW]));
    await click(screen.getByRole('button', { name: /^Course/ }));
    await click(await screen.findByRole('option', { name: 'First aid' }));
    expect(lastPush().search).toBe(`?course=${COURSE_ID}`);
  });

  it.each([
    [{}, 'Nothing here yet'],
    [{ kind: 'started' }, 'No steps match'],
    [{ after: 'c9' }, 'No older steps'],
  ] as const)('says why it is empty for %j', (changes, title) => {
    show(view([], changes));
    expect(screen.getByText(title)).toBeTruthy();
  });

  it('offers the last seven days when the search was stopped', async () => {
    const problem = { kind: 'too_broad' } as const;
    show({ kind: 'problem', state: NO_FILTERS, names: NO_NAMES, problem });
    await click(screen.getByRole('button', { name: 'Show the last 7 days' }));
    expect([...lastPush().searchParams.keys()]).toContain('from');
  });
});
