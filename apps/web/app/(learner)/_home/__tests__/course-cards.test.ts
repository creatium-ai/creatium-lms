import { expect, it } from 'vitest';
import { myCourse } from '../../../../test/learning';
import type { MyCourse } from '../../../_api/my-course';
import { courseCards, firstOf, isAllFinished } from '../course-cards';

function course(title: string, over: Partial<MyCourse> = {}): MyCourse {
  const base = myCourse();
  return {
    ...base,
    enrolmentId: title,
    course: { ...base.course, id: title, title },
    ...over,
  } as MyCourse;
}

it('puts started courses first and finished ones last, each with how far it is', () => {
  const cards = courseCards([
    course('done', { state: 'completed' }),
    course('new'),
    course('begun', { state: 'in_progress' }),
  ]);
  expect(cards.map(({ title, percent, href }) => [title, percent, href])).toEqual([
    ['begun', 0, '/learner?course=begun'],
    ['new', null, '/learner?course=new'],
    ['done', 100, '/learner?course=done'],
  ]);
});

it('opens on a started course, else on one to start, and never on one that cannot open', () => {
  const offline = course('offline', { state: 'in_progress', available: false });
  const begun = course('begun', { state: 'in_progress' });
  expect(firstOf([offline, course('new'), begun])?.enrolmentId).toBe('begun');
  expect(firstOf([offline, course('new')])?.enrolmentId).toBe('new');
  expect(firstOf([offline])).toBeUndefined();
});

it('keeps an offline completion only when the server counts it', () => {
  const gone = course('gone', { state: 'completed', available: false });
  expect(courseCards([gone])).toEqual([]);
  expect(courseCards([{ ...gone, countedAs: 'completed' }])).toMatchObject([
    { state: 'completed', closed: null },
  ]);
});

it('says that lessons were added to a finished course, after the courses never finished', () => {
  const grown = course('grown', { state: 'completed', itemCounts: { total: 3, completed: 2 } });
  const done = course('done', { state: 'completed', itemCounts: { total: 2, completed: 2 } });
  const cards = courseCards([done, grown, course('new')]);
  expect(cards.map(({ title, state, percent, added }) => [title, state, percent, added])).toEqual([
    ['new', 'not_started', null, 0],
    ['grown', 'in_progress', 66, 1],
    ['done', 'completed', 100, 0],
  ]);
  expect(firstOf([done, grown])?.enrolmentId).toBe('grown');
  expect([isAllFinished([done]), isAllFinished([done, grown])]).toEqual([true, false]);
});

it('has the date of a course still to do, and the day of a finished one', () => {
  const dueAt = '2020-01-02T12:00:00.000Z';
  const completedAt = '2020-01-01T12:00:00.000Z';
  const finished = { dueAt, completedAt, state: 'completed' } as const;
  const [open, grown, done] = courseCards([
    course('open', { dueAt }),
    course('grown', { ...finished, itemCounts: { total: 3, completed: 2 } }),
    course('done', finished),
  ]);
  expect(open).toMatchObject({ due: { at: dueAt, overdue: true }, completedAt: undefined });
  expect(grown).toMatchObject({ added: 1, due: undefined, completedAt: undefined });
  expect(done).toMatchObject({ due: undefined, completedAt });
});

it('starts a new learner with the course due soonest, where the theme asks for it', () => {
  const undated = course('undated');
  const later = course('later', { dueAt: '2027-01-04T12:00:00.000Z' });
  const sooner = course('sooner', { dueAt: '2026-12-30T12:00:00.000Z' });
  const begun = course('begun', { state: 'in_progress' });
  expect(firstOf([undated, later, sooner], true)?.enrolmentId).toBe('sooner');
  expect(firstOf([undated, later, sooner])?.enrolmentId).toBe('undated');
  expect(firstOf([undated, sooner, begun], true)?.enrolmentId).toBe('begun');
});

it('keeps a finished course whose access ended, with that day, and leaves out an unfinished one', () => {
  const access = { endsAt: '2026-01-14T23:59:59.000Z', ended: true };
  const closed = { ...access, available: false };
  const cards = courseCards([
    course('done', { ...closed, state: 'completed', countedAs: 'completed' }),
    course('begun', { ...closed, state: 'in_progress', countedAs: 'ended' }),
    course('new', { ...closed, countedAs: 'ended' }),
    course('open', { endsAt: '2099-01-14T23:59:59.000Z' }),
  ]);
  expect(cards.map(({ title, closed: day }) => [title, day])).toEqual([
    ['open', undefined],
    ['done', access],
  ]);
});
