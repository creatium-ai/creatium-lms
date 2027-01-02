import { describe, expect, it } from 'vitest';
import { SUMMARY_DUE_SOON_DAYS } from '@open-lms/contracts';
import { myCourse } from '../../../../test/learning';
import { courseCards } from '../course-cards';
import { dueCourses, remindersFor, utcDay, nextMidnight, nextChange } from '../due-reminders';
import type { CourseCard, HomeCourse } from '../model';

const tomorrow = '2027-01-01T23:59:59.999Z';
const late = '2026-12-30T23:59:59.999Z';
const now = Date.parse('2026-12-31T12:00:00Z');
const today = utcDay(now);
const card = (id: string, at: string): CourseCard => ({
  id,
  title: id,
  cover: '/course.jpg',
  state: 'not_started',
  percent: null,
  href: '/learner?course=' + id,
  due: { at, overdue: false },
});

describe('reminders on Home', () => {
  it('uses one deadline per course, earliest first, and omits closed and finished courses', () => {
    const list = dueCourses(
      [
        card('A', tomorrow),
        card('B', tomorrow),
        card('B', late),
        card('C', '2026-12-31T23:59:59Z'),
        { ...card('closed', late), closed: null },
        { ...card('done', late), state: 'completed' },
        { ...card('none', late), due: undefined },
      ],
      null,
    );
    const shown = remindersFor(list, now);
    expect(shown.map(({ id, description }) => [id, description])).toEqual([
      ['B', '1 day late, was due December 30'],
      ['C', 'Due today, December 31'],
      ['A', 'Due tomorrow, January 1'],
    ]);
  });
  it('uses the summary window, caps the preview and ignores invalid dates', () => {
    const at = (offset: number) => new Date((today + offset) * 86_400_000).toISOString();
    const due = dueCourses(
      [
        card('A', at(SUMMARY_DUE_SOON_DAYS)),
        card('B', at(SUMMARY_DUE_SOON_DAYS + 1)),
        card('no', 'bad date'),
      ],
      null,
    );
    expect(remindersFor(due, now).map(({ id }) => id)).toEqual(['A']);
    const four = dueCourses(
      [1, 2, 3, 4].map((n) => card(String(n), at(n))),
      null,
    );
    expect(remindersFor(four, now).map(({ id }) => id)).toEqual(['1', '2', '3']);
    expect(remindersFor(four, now)[2]?.description).toBe('Due in 3 days, January 3');
  });
  it('sends the active course to the next lesson and another to its own course', () => {
    const active: HomeCourse = {
      id: 'A',
      title: 'A',
      cover: '/cover.jpg',
      percent: 20,
      state: 'in_progress',
      href: '/courses/A/items/next',
      action: 'Continue',
      upskillHref: '/courses/A/upskill',
      unit: 'Modules',
      modules: [],
    };
    const list = dueCourses(
      [{ ...card('A', late), state: 'in_progress' }, card('B', tomorrow)],
      active,
    );
    expect(list.map(({ action, href }) => [action, href])).toEqual([
      ['Continue', active.href],
      ['Start', '/courses/B'],
    ]);
  });
  it('rolls the wording over at UTC midnight including across a new year', () => {
    const now = Date.parse('2026-12-31T23:59:59.999Z');
    expect(nextMidnight(now)).toBe(1);
    const row = dueCourses([card('A', late)], null);
    expect(remindersFor(row, now + 1)[0]?.description).toBe('2 days late, was due December 30');
  });
});

it('replaces a reminder at the exact end of access, before limiting the list', () => {
  const endsAt = new Date(now + 1000).toISOString();
  const expiring = courseCards([myCourse({ dueAt: late, endsAt })]);
  const list = dueCourses([...expiring, ...['A', 'B', 'C'].map((id) => card(id, tomorrow))], null);
  expect(remindersFor(list, now + 999).map(({ id }) => id)).toEqual([expiring[0]?.id, 'A', 'B']);
  expect(nextChange(list, now)).toBe(1000);
  expect(remindersFor(list, now + 1000).map(({ id }) => id)).toEqual(['A', 'B', 'C']);
  expect(nextChange(list, now + 1000)).toBe(nextMidnight(now + 1000));
});

it('orders deadlines by time and turns late immediately after a timed deadline', () => {
  const list = dueCourses(
    [card('Later', '2026-12-31T18:00:00Z'), card('First', '2026-12-31T12:00:00Z')],
    null,
  );
  expect(nextChange(list, now)).toBe(1);
  expect(remindersFor(list, now)[0]).toMatchObject({ id: 'First', late: false });
  expect(remindersFor(list, now + 1)[0]).toMatchObject({
    id: 'First',
    late: true,
    description: 'Overdue today, December 31',
  });
  expect(nextChange(list, now + 1)).toBe(6 * 3600000);
});
