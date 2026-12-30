'use client';

import { useRef, useState, type JSX } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { CourseRow } from '../../_courses/course-row';
import { hasNoCourses } from '../../_courses/no-courses';
import {
  dueOfRow,
  groupCourses,
  reopenedIn,
  type Grouped,
  type PathDue,
} from '../../_courses/path-groups';
import { useActiveCourse } from '../../_courses/use-active-course';
import { useCoursePages } from '../../_courses/use-course-pages';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { Shown, useFocusAdded } from '../_shared/added-courses';
import { ChoiceDoubt } from '../_shared/ChoiceDoubt';
import type { CoursesProps } from '../types';
import { ActiveCourse } from './ActiveCourse';
import { CourseList } from './CourseList';
import styles from './courses.module.css';
import { MoreCourses, NoCourses } from './parts';
import { PathList } from './PathList';
import ui from './ui.module.css';

interface FilterProps {
  showFinished: boolean;
  onChange: (showFinished: boolean) => void;
}

function Filter({ showFinished, onChange }: FilterProps): JSX.Element {
  return (
    <div className={ui.pills} role="group" aria-label="Show">
      {[false, true].map((finished) => (
        <button
          key={String(finished)}
          type="button"
          className={ui.pill}
          aria-pressed={showFinished === finished}
          onClick={() => onChange(finished)}
        >
          {finished ? 'Finished' : 'To do'}
        </button>
      ))}
    </div>
  );
}

interface EmptyProps {
  showFinished: boolean;
  active: boolean;
  /** The server holds more courses than are listed, so nobody knows yet that there is nothing. */
  moreToLoad: boolean;
}

function Empty({ showFinished, active, moreToLoad }: EmptyProps): JSX.Element {
  const toDo = active ? 'New courses show here.' : 'Nothing to do right now.';
  const all = showFinished ? 'Courses you finish show here.' : toDo;
  return <p className={ui.empty}>{moreToLoad ? 'None among the courses shown so far.' : all}</p>;
}

interface AssignedProps extends Grouped {
  active: CourseRow | undefined;
  dueOf: (row: CourseRow) => PathDue | undefined;
  onMakeActive: (row: CourseRow) => void;
  moreToLoad: boolean;
}

/** What is to do or what is finished: the learning paths first, then the other courses. */
function Assigned(props: AssignedProps): JSX.Element {
  const { groups, singles, active, dueOf, onMakeActive, moreToLoad } = props;
  const [showFinished, setShowFinished] = useState(false);
  const paths = groups.filter((group) => group.isDone === showFinished);
  const others = showFinished ? singles : [...singles, ...reopenedIn(groups)];
  const rows = others.filter(
    (row) => (row.state === 'completed') === showFinished && (showFinished || row !== active),
  );
  return (
    <>
      <div className={styles.head}>
        <h2 id="assigned">Assigned to you</h2>
        <Filter showFinished={showFinished} onChange={setShowFinished} />
      </div>
      <PathList groups={paths} activeKey={active?.key} onMakeActive={onMakeActive} />
      {paths.length === 0 && rows.length === 0 ? (
        <Empty showFinished={showFinished} active={active !== undefined} moreToLoad={moreToLoad} />
      ) : null}
      {paths.length > 0 && rows.length > 0 ? (
        <h3 className={styles.others}>Other courses</h3>
      ) : null}
      {rows.length === 0 ? null : (
        <CourseList rows={rows} dueOf={dueOf} onMakeActive={onMakeActive} />
      )}
    </>
  );
}

/** One active course at the top, the rest below. */
function Listed(props: CoursesProps): JSX.Element {
  const { first, due, paths, next, asked = null, askedCourse } = props;
  const { pages, more } = useCoursePages(first);
  const root = useRef<HTMLDivElement>(null);
  useFocusAdded(root, pages);
  const grouped = groupCourses([...pages.items, next, askedCourse], paths);
  const { row: active, pick, hold, isUnsure } = useActiveCourse(first, grouped, asked);
  const showMore = (button: HTMLButtonElement): void => {
    hold();
    more(button);
  };
  const dueOf = (row: CourseRow): PathDue | undefined => {
    const day = due?.[row.key];
    return day === undefined ? dueOfRow(grouped.groups, row) : { at: day, overdue: false };
  };
  return (
    <div ref={root} className={styles.listed}>
      <ChoiceDoubt isUnsure={isUnsure} className={ui.empty} />
      {active === undefined ? null : <ActiveCourse row={active} due={dueOf(active)} />}
      <section aria-labelledby="assigned">
        {paths === null ? (
          <p className={`${ui.empty} ${styles.note}`} role="status">
            Your learning paths could not load. Your courses are all here.
          </p>
        ) : null}
        <Assigned
          {...grouped}
          active={active}
          dueOf={dueOf}
          onMakeActive={pick}
          moreToLoad={pages.cursor !== null}
        />
        <MoreCourses pages={pages} more={showMore} />
      </section>
      <Shown pages={pages} />
    </div>
  );
}

export function Courses(props: CoursesProps): JSX.Element {
  if (hasNoCourses(props.first)) {
    return (
      <>
        <VisuallyHidden as="h1">{MY_COURSES_TITLE}</VisuallyHidden>
        <NoCourses />
      </>
    );
  }
  return (
    <div className={`${ui.pane} ${styles.courses}`}>
      <h1 className={ui.title}>{MY_COURSES_TITLE}</h1>
      <Listed {...props} />
    </div>
  );
}
