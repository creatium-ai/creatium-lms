import { expect, it } from 'vitest';
import { myCourse } from '../../../../test/learning';
import { filterRows } from '../filter-rows';
import { groupCourses } from '../path-groups';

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
