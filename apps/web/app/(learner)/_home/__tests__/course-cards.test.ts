import { expect, it } from 'vitest';
import { myCourse } from '../../../../test/learning';
import type { MyCourse } from '../../../_api/my-course';
import { courseCards, firstOf } from '../course-cards';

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

it('leaves out a finished course that was taken offline, as it cannot open', () => {
  expect(courseCards([course('gone', { state: 'completed', available: false })])).toEqual([]);
});
