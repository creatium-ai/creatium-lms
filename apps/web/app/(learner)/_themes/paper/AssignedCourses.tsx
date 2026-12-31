import { useRef, type JSX, type ReactNode } from 'react';
import type { CourseRow } from '../../_courses/course-row';
import {
  filterGroups,
  filterRows,
  type CourseFilter,
  type Shown,
} from '../../_courses/filter-rows';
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
  const noMatch = found.words === '' ? 'No course has that name.' : 'No course or lesson found.';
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
  if (list.rows.length === 0) {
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

interface AssignedCoursesProps extends Grouped, Omit<CourseListProps, 'rows'> {
  parts: ListParts;
  searchState: LessonSearchState;
  moreToLoad: boolean;
  /** What to say above the courses. */
  note?: ReactNode;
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

export function AssignedCourses(props: AssignedCoursesProps): JSX.Element {
  const { groups, singles, dueOf, moreToLoad, active, onMakeActive, parts, note } = props;
  const { filter, onChange, found } = props.searchState;
  const search = useRef<HTMLInputElement>(null);
  const activity = { active, onMakeActive, parts };
  const isActive = (row: CourseRow | null): boolean => row !== null && row.key === active?.key;
  const paths = firstWhere(filterGroups(groups, filter), ({ steps }) =>
    steps.some(({ row }) => isActive(row)),
  );
  const rows = firstWhere(filterRows(singles, filter), isActive);
  const others = (
    <Others key="others" rows={rows} dueOf={dueOf} isNamed={paths.length > 0} {...activity} />
  );
  const leads = rows.some(isActive);
  return (
    <>
      <parts.Filters search={search} filter={filter} onChange={onChange} />
      {note}
      {leads ? others : null}
      <PathList groups={paths.filter(({ isDone }) => !isDone)} {...activity} />
      {leads ? null : others}
      <PathList groups={paths.filter(({ isDone }) => isDone)} {...activity} />
      {paths.length + rows.length === 0 ? (
        <Empty filter={filter} found={found} moreToLoad={moreToLoad} />
      ) : null}
      <FoundLessons search={search} found={found} />
    </>
  );
}
