import { describe, expect, it } from 'vitest';
import { myCourse } from '../../../../test/learning';
import type { MyCourse } from '../../../_api/my-course';
import { filterGroups, filterRows } from '../filter-rows';
import { groupCourses, type PathGroup } from '../path-groups';

const titled = (title: string) =>
  myCourse({
    enrolmentId: title,
    course: { ...myCourse().course, id: crypto.randomUUID(), title },
  });

it.each([
  ['cafe', ['Café basics']],
  ['CAFÉ', ['Café basics']],
  ['résumé', ['Resume writing']],
  ['lukasz', ['Coffee with Łukasz']],
  ['tea', []],
])('finds the courses for "%s", whatever the accents', (query, found) => {
  const { singles } = groupCourses(
    [titled('Café basics'), titled('Resume writing'), titled('Coffee with Łukasz')],
    [],
  );
  const shown = filterRows(singles, { shown: 'all', query });
  expect(shown.map(({ title }) => title)).toEqual(found);
});

describe('the filter goes by what the figures count', () => {
  const ENDED = { endsAt: '2026-01-14T23:59:59.000Z', ended: true, available: false };
  const course = (title: string, over: Partial<MyCourse>): MyCourse => ({
    ...titled(title),
    ...over,
  });
  const LIST = [
    course('new', { countedAs: 'not_started' }),
    course('begun', { state: 'in_progress', countedAs: 'in_progress' }),
    course('done', { state: 'completed', countedAs: 'completed' }),
    course('new, closed', { ...ENDED, countedAs: 'ended' }),
    course('begun, closed', { ...ENDED, state: 'in_progress', countedAs: 'ended' }),
    course('done, closed', { ...ENDED, state: 'completed', countedAs: 'completed' }),
  ];
  const TABLE = [
    ['all', LIST.map(({ enrolmentId }) => enrolmentId)],
    ['not_started', ['new']],
    ['in_progress', ['begun']],
    ['completed', ['done', 'done, closed']],
  ] as const;

  it.each(TABLE)('%s', (shown, titles) => {
    const { singles } = groupCourses(LIST, []);
    const found = filterRows(singles, { shown, query: '' }).map(({ title }) => title);
    expect(found.toSorted()).toEqual([...titles].sort());
  });

  it.each(TABLE)('%s, for the courses of a learning path', (shown, titles) => {
    const steps = groupCourses(LIST, []).singles.map((row) => ({
      row,
      courseId: row.courseId,
      title: row.title,
      completedAt: null,
    }));
    const path = { steps } as unknown as PathGroup;
    const [found] = filterGroups([path], { shown, query: '' });
    expect(found?.steps.map(({ title }) => title).sort()).toEqual([...titles].sort());
  });

  it('goes by the state with an API that does not say what is counted as what', () => {
    const { singles } = groupCourses([course('begun', { ...ENDED, state: 'in_progress' })], []);
    expect(filterRows(singles, { shown: 'in_progress', query: '' })).toHaveLength(1);
  });
});
