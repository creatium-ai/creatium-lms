import { useState, type JSX } from 'react';
import type { CourseRow } from '../../_courses/course-row';
import {
  filterGroups,
  filterRows,
  type CourseFilter,
  type Shown,
} from '../../_courses/filter-rows';
import type { Grouped, PathDue } from '../../_courses/path-groups';
import type { Activity } from './CourseCard';
import { CourseFilters } from './CourseFilters';
import { CourseList } from './CourseList';
import styles from './courses.module.css';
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
  /** The server holds more courses than are listed, so nobody knows yet that there is nothing. */
  moreToLoad: boolean;
}

function Empty({ filter, moreToLoad }: EmptyProps): JSX.Element {
  const nothing = filter.query.trim() === '' ? NOTHING[filter.shown] : 'No course has that name.';
  return (
    <p className={ui.empty} role="status">
      {moreToLoad ? 'None among the courses shown so far.' : nothing}
    </p>
  );
}

interface OthersProps extends Activity {
  rows: readonly CourseRow[];
  dueOf: (row: CourseRow) => PathDue | undefined;
  /** With learning paths next to them, these say that they are the other ones. */
  isNamed: boolean;
}

function Others({ isNamed, ...list }: OthersProps): JSX.Element | null {
  if (list.rows.length === 0) {
    return null;
  }
  return isNamed ? (
    <section className={styles.group} aria-labelledby="other-courses">
      <div className={styles.groupHead}>
        <h2 id="other-courses">Other courses</h2>
      </div>
      <CourseList {...list} />
    </section>
  ) : (
    <CourseList {...list} />
  );
}

interface AssignedCoursesProps extends Grouped, Activity {
  dueOf: OthersProps['dueOf'];
  moreToLoad: boolean;
}

/** The active course stands first; its learning path, if it has one, comes with it. */
function firstWhere<T>(all: readonly T[], isFirst: (one: T) => boolean): T[] {
  return [...all].sort((one, other) => Number(isFirst(other)) - Number(isFirst(one)));
}

export function AssignedCourses(props: AssignedCoursesProps): JSX.Element {
  const { groups, singles, dueOf, moreToLoad, active, onMakeActive } = props;
  const [filter, setFilter] = useState<CourseFilter>({ shown: 'all', query: '' });
  const activity = { active, onMakeActive };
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
      <CourseFilters filter={filter} onChange={setFilter} />
      {leads ? others : null}
      <PathList groups={paths.filter(({ isDone }) => !isDone)} {...activity} />
      {leads ? null : others}
      <PathList groups={paths.filter(({ isDone }) => isDone)} {...activity} />
      {paths.length + rows.length === 0 ? <Empty filter={filter} moreToLoad={moreToLoad} /> : null}
    </>
  );
}
