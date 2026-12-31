import { useRef, type JSX, type ReactNode } from 'react';
import type { CourseRow } from '../../_courses/course-row';
import {
  filterGroups,
  filterOffers,
  filterRows,
  type CourseFilter,
  type Shown,
} from '../../_courses/filter-rows';
import type { Offers } from '../../_courses/use-offers';
import type { Grouped } from '../../_courses/path-groups';
import type { LessonsFound } from '../../_courses/use-found-lessons';
import type { CourseListProps, ListParts } from './list-parts';
import { FoundLessons } from './parts';
import { PathList } from './PathList';
import ui from './ui.module.css';

const NOTHING: Readonly<Record<Shown, string>> = {
  all: 'Nothing to do right now.',
  in_progress: 'Nothing in progress right now.',
  not_started: 'No course is waiting to be started.',
  completed: 'Courses you finish show here.',
  not_enrolled: 'You are enrolled in all of them.',
};

interface EmptyProps {
  filter: CourseFilter;
  found: LessonsFound;
  /** The server holds more courses than are listed, so nobody knows yet that there is nothing. */
  moreToLoad: boolean;
}

function Empty({ filter, found, moreToLoad }: EmptyProps): JSX.Element | null {
  if (found.isSearching || found.items.length > 0 || found.status === 'failed') {
    return null;
  }
  const noMatch = found.words ? 'No course or lesson found.' : 'No course has that name.';
  const nothing = filter.query.trim() === '' ? NOTHING[filter.shown] : noMatch;
  return (
    <p className={ui.empty} role="status">
      {moreToLoad ? 'None among the courses shown so far.' : nothing}
    </p>
  );
}

interface OthersProps extends CourseListProps {
  parts: ListParts;
  /** With learning paths next to them, these say that they are the other ones. */
  isNamed: boolean;
}

function Others({ isNamed, parts, ...list }: OthersProps): JSX.Element | null {
  const { styles, List } = parts;
  if (list.rows.length + list.offers.length === 0) {
    return null;
  }
  return isNamed ? (
    <section className={styles.group} aria-labelledby="other-courses">
      <div className={styles.groupHead}>
        <h2 id="other-courses">Other courses</h2>
      </div>
      <List {...list} />
    </section>
  ) : (
    <List {...list} />
  );
}

interface AssignedCoursesProps extends Grouped, Omit<CourseListProps, 'rows' | 'onEnroll'> {
  parts: ListParts;
  offered: Pick<Offers, 'any' | 'join' | 'settle'>;
  searchState: LessonSearchState;
  moreToLoad: boolean;
  /** What to say above the courses. */
  note?: ReactNode;
  /** The way to more of the person's own courses. */
  more: ReactNode;
}

export interface LessonSearchState {
  filter: CourseFilter;
  onChange: (filter: CourseFilter) => void;
  found: LessonsFound;
}

/** The active course stands first; its learning path, if it has one, comes with it. */
function firstWhere<T>(all: readonly T[], isFirst: (one: T) => boolean): T[] {
  return [...all].sort((one, other) => Number(isFirst(other)) - Number(isFirst(one)));
}

function useFilter({ offered, searchState, onMakeActive }: AssignedCoursesProps) {
  const { filter: picked, onChange } = searchState;
  const hasAllOffers = picked.shown === 'not_enrolled' && offered.any;
  // Read again, the page can have none to offer any more, and then this choice is gone.
  const isGone = picked.shown === 'not_enrolled' && !offered.any;
  const filter: CourseFilter = isGone ? { ...picked, shown: 'all' } : picked;
  const change = (next: CourseFilter): void => {
    if (next.shown !== filter.shown) {
      offered.settle();
    }
    onChange(next);
  };
  const pick = (row: CourseRow) => {
    if (hasAllOffers) {
      change({ ...filter, shown: 'all' });
    }
    onMakeActive(row);
  };
  return { filter, change, hasAllOffers, pick };
}

export function AssignedCourses(props: AssignedCoursesProps): JSX.Element {
  const { groups, singles, dueOf, active, parts, offered } = props;
  const { filter, change, hasAllOffers, pick } = useFilter(props);
  const search = useRef<HTMLInputElement>(null);
  const { found } = props.searchState;
  const activity = { active, onMakeActive: pick, parts };
  const isActive = (row: CourseRow | null): boolean => row !== null && row.key === active?.key;
  const paths = firstWhere(filterGroups(groups, filter), ({ steps }) =>
    steps.some(({ row }) => isActive(row)),
  );
  const rows = firstWhere(filterRows(singles, filter), isActive);
  const offers = filterOffers(props.offers, filter);
  const list = { rows, offers, onEnroll: offered.join, dueOf, ...activity };
  const others = <Others key="others" isNamed={paths.length > 0} {...list} />;
  const leads = rows.some(isActive);
  return (
    <>
      <parts.Filters search={search} filter={filter} onChange={change} hasOffers={offered.any} />
      {props.note}
      {leads ? others : null}
      <PathList groups={paths.filter(({ isDone }) => !isDone)} {...activity} />
      {leads ? null : others}
      <PathList groups={paths.filter(({ isDone }) => isDone)} {...activity} />
      {paths.length + rows.length + offers.length === 0 ? (
        <Empty filter={filter} found={found} moreToLoad={props.moreToLoad && !hasAllOffers} />
      ) : null}
      <FoundLessons search={search} found={found} />
      {hasAllOffers ? null : props.more}
    </>
  );
}
