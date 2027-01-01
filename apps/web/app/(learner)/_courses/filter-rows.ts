import { looseText } from '@open-lms/maker-ui';
import type { CourseRow, CourseState } from './course-row';
import type { ShownOffer } from './offers';
import type { PathGroup, PathStep } from './path-groups';

/** Which courses the list shows. */
export type Shown = CourseState | 'all' | 'not_enrolled';

export interface CourseFilter {
  shown: Shown;
  /** What was typed in the search field. */
  query: string;
}

// "cafe" finds Café, as every search of the API does.
const plain = (text: string): string => looseText(text.trim());

const matches = (
  { shown, query }: CourseFilter,
  { title, state }: { title: string; state: CourseState | null },
): boolean => (shown === 'all' || shown === state) && plain(title).includes(plain(query));

/** The filter that has a course, besides all of them. None has one that closed unfinished. */
const shownAs = ({ isOver, state }: CourseRow): CourseState | null => (isOver ? null : state);

/**
 * The same for a course of a path. Its row knows best: one that is renewed was completed too. Null
 * while that part of the list is not read, unless the path says it was completed.
 */
const stepShownAs = ({ row, completedAt }: PathStep): CourseState | null => {
  if (row) {
    return shownAs(row);
  }
  return completedAt === null ? null : 'completed';
};

/** The courses to show, with those that are done at the end. */
export function filterRows(rows: readonly CourseRow[], filter: CourseFilter): CourseRow[] {
  const isDone = ({ state }: CourseRow): number => Number(state === 'completed');
  return rows
    .filter((row) => matches(filter, { title: row.title, state: shownAs(row) }))
    .sort((one, other) => isDone(one) - isDone(other));
}

/** The courses to enroll in, and among the person's own those they enrolled in just now. */
export function filterOffers(offers: readonly ShownOffer[], filter: CourseFilter): ShownOffer[] {
  const isNew = filter.shown === 'not_enrolled';
  return offers.filter(({ title, row, isOld }) =>
    isNew
      ? !isOld && matches({ ...filter, shown: 'all' }, { title, state: null })
      : matches(filter, { title, state: row?.state ?? null }),
  );
}

/** The paths with a course to show, each with only those courses. */
export function filterGroups(groups: readonly PathGroup[], filter: CourseFilter): PathGroup[] {
  return groups
    .map((group) => ({
      ...group,
      steps: group.steps.filter((step) =>
        matches(filter, { title: step.title, state: stepShownAs(step) }),
      ),
    }))
    .filter(
      ({ steps }, index) =>
        // A path none of whose courses could be read is still said to be there.
        steps.length > 0 ||
        (groups[index]?.steps.length === 0 && filter.shown === 'all' && plain(filter.query) === ''),
    );
}
