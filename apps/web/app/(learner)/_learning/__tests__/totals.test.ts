import { MyLearningSummary } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { COURSE_ID, learningSummary } from '../../../../test/learning';
import { sampleSummary } from '../sample-summary';
import { skillsOf, totalsOf, upskillOf } from '../totals';

describe('what the courses add up to', () => {
  it('shows the figures of the server as they are', () => {
    const courses = { total: 9, notStarted: 1, inProgress: 3, completed: 5 };
    expect(
      totalsOf(learningSummary({ courses, dueSoon: 2, timeSpentSeconds: 300.5 })),
    ).toMatchObject({
      finished: 5,
      inProgress: 3,
      notStarted: 1,
      all: 9,
      dueSoon: 2,
      timeSpentSeconds: 300.5,
      recent: [],
    });
  });

  it('counts a completed course with new lessons as in progress, and says how many', () => {
    const courses = { total: 3, notStarted: 1, inProgress: 0, completed: 2 };
    const lastActivityAt = '2026-12-20T09:00:00.000Z';
    const grown = { courseId: COURSE_ID, title: 'Fire safety', state: 'completed' as const };
    const recent = [{ ...grown, progress: 1, added: 3, lastActivityAt }];
    expect(totalsOf(learningSummary({ courses, reopened: 1, recent }))).toMatchObject({
      finished: 1,
      inProgress: 1,
      notStarted: 1,
      recent: [{ percent: null, added: 3 }],
    });
  });

  it('has all courses as their own figure: some may have closed unfinished', () => {
    const courses = { total: 4, notStarted: 1, inProgress: 0, completed: 1, ended: 2 };
    const { all, finished, inProgress, notStarted } = totalsOf(learningSummary({ courses }));
    expect([all, finished, inProgress, notStarted]).toEqual([4, 1, 0, 1]);
  });

  it('names each month, in the order the server gives', () => {
    const months = [
      { month: '2026-12', completed: 2 },
      { month: '2027-01', completed: 1 },
    ];
    expect(totalsOf(learningSummary({ months })).months).toEqual([
      { id: '2026-12', label: 'Dec', finished: 2 },
      { id: '2027-01', label: 'Jan', finished: 1 },
    ]);
  });

  it('gives a course in progress its percent, never 100, and a completed one none', () => {
    const lastActivityAt = '2026-12-20T09:00:00.000Z';
    const course = { courseId: COURSE_ID, title: 'Fire safety at work', lastActivityAt };
    const recent = [
      { ...course, state: 'in_progress' as const, progress: 0.339 },
      { ...course, state: 'in_progress' as const, progress: 1 },
      { ...course, state: 'completed' as const, progress: 1 },
    ];
    const shown = { id: COURSE_ID, title: 'Fire safety at work', at: lastActivityAt };
    expect(totalsOf(learningSummary({ recent })).recent).toEqual([
      { ...shown, percent: 33 },
      { ...shown, percent: 99 },
      { ...shown, percent: null },
    ]);
  });
});

it('adds up the sample courses in the shape of the API', () => {
  const summary = sampleSummary(new Date('2026-12-22T10:00:00.000Z'));
  // Sample courses have readable names for ids, so only the ids differ from the real shape.
  const recent = summary.recent.map((course) => ({ ...course, courseId: COURSE_ID }));
  expect(MyLearningSummary.safeParse({ ...summary, recent }).error).toBeUndefined();
  const { total, notStarted, inProgress, completed } = summary.courses;
  expect(notStarted + inProgress + completed).toBe(total);
  expect(summary.months.at(-1)).toEqual({ month: '2026-12', completed: 1 });
  expect(summary.recent[0]?.state).toBe('completed');
});

describe('the skills of a profile', () => {
  const skills = [
    { skillId: 'both', name: 'Negotiation', level: 2, target: 4, gap: 2 },
    { skillId: 'level', name: 'Forecasting', level: 3 },
    { skillId: 'target', name: 'Objection handling', target: 3 },
  ];

  it('keeps the level and target the profile has, and never fills in one it lacks', () => {
    expect(skillsOf({ skills })).toEqual([
      { id: 'both', title: 'Negotiation', level: 2, target: 4, practice: null },
      { id: 'level', title: 'Forecasting', level: 3, target: null, practice: null },
      { id: 'target', title: 'Objection handling', level: null, target: 3, practice: null },
    ]);
  });

  it('opens a skill by its id, and nothing for a skill that is not in the profile', () => {
    expect(upskillOf({ skills }, 'both')).toMatchObject({ title: 'Negotiation', courses: [] });
    expect(upskillOf({ skills }, 'other')).toBeUndefined();
  });

  it('shows the courses for a skill with the day they were finished, and keeps its level', () => {
    const course = (id: string, state: 'not_started' | 'in_progress' | 'completed') => ({
      id,
      title: `Course ${id}`,
      state,
      completedOn: state === 'completed' ? '2026-12-08' : null,
    });
    const courses = [
      course('a', 'completed'),
      course('b', 'in_progress'),
      course('c', 'not_started'),
    ];
    const upskill = upskillOf({ skills }, 'both', courses);
    expect(upskill?.standing).toEqual({ level: 2, target: 4 });
    expect(upskill?.courses).toEqual([
      {
        id: 'a',
        title: 'Course a',
        text: 'Completed Dec 8, 2026',
        href: '/courses/a',
        action: 'Open',
      },
      {
        id: 'b',
        title: 'Course b',
        text: 'In progress',
        href: '/courses/b',
        action: 'Continue',
      },
      {
        id: 'c',
        title: 'Course c',
        text: 'Not started',
        href: '/courses/c',
        action: undefined,
      },
    ]);
  });
});
