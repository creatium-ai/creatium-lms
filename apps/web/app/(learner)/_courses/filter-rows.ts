import type { CourseRow, CourseState } from './course-row';
import type { PathGroup, PathStep } from './path-groups';

/** Which courses the list shows. */
export type Shown = CourseState | 'all';

export interface CourseFilter {
  shown: Shown;
  /** What was typed in the search field. */
  query: string;
}

// "cafe" finds Café, as every search of the API does.
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .trim()
    .toLowerCase();

const matches = (
  { shown, query }: CourseFilter,
  { title, state }: { title: string; state: CourseState | null },
): boolean => (shown === 'all' || shown === state) && plain(title).includes(plain(query));

/** How far a course of a path is; null while that part of the list is not read. */
const stateOf = ({ row, completedAt }: PathStep): CourseState | null =>
  completedAt === null || row?.added ? (row?.state ?? null) : 'completed';

/** The courses to show, with those that are done at the end. */
export function filterRows(rows: readonly CourseRow[], filter: CourseFilter): CourseRow[] {
  const isDone = ({ state }: CourseRow): number => Number(state === 'completed');
  return rows
    .filter((row) => matches(filter, row))
    .sort((one, other) => isDone(one) - isDone(other));
}

/** The paths with a course to show, each with only those courses. */
export function filterGroups(groups: readonly PathGroup[], filter: CourseFilter): PathGroup[] {
  return groups
    .map((group) => ({
      ...group,
      steps: group.steps.filter((step) =>
        matches(filter, { title: step.title, state: stateOf(step) }),
      ),
    }))
    .filter(
      ({ steps }, index) =>
        // A path none of whose courses could be read is still said to be there.
        steps.length > 0 ||
        (groups[index]?.steps.length === 0 && filter.shown === 'all' && plain(filter.query) === ''),
    );
}
