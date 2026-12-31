'use client';

import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { CourseRow } from '../../_courses/course-row';
import type { CourseFilter } from '../../_courses/filter-rows';
import { hasNoCourses } from '../../_courses/no-courses';
import { dueOfRow, groupCourses, type PathDue } from '../../_courses/path-groups';
import { useActiveCourse } from '../../_courses/use-active-course';
import { useCoursePages } from '../../_courses/use-course-pages';
import { useFoundLessons } from '../../_courses/use-found-lessons';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { StaleLearnerState } from '../../_ui/StaleLearnerState';
import { Shown, useFocusAdded } from '../_shared/added-courses';
import { ChoiceDoubt } from '../_shared/ChoiceDoubt';
import { useCoach } from '../_shared/CoachTalk';
import type { CoursesProps } from '../types';
import { AssignedCourses, type LessonSearchState } from './AssignedCourses';
import { CourseFilters } from './CourseFilters';
import { CourseList } from './CourseList';
import styles from './courses.module.css';
import type { ListParts } from './list-parts';
import { NoCourses } from './NoCourses';
import { MoreCourses } from './parts';
import { PathCourse } from './PathCourse';
import ui from './ui.module.css';

type Root = RefObject<HTMLElement | null>;

/** The pressed button goes away, so the focus moves to the course that is active now. */
function useFocusPicked(root: Root, picked: string | null): void {
  useEffect(() => {
    if (picked !== null) {
      root.current?.querySelector<HTMLElement>('[data-course][aria-current] a')?.focus();
    }
  }, [picked, root]);
}

/** The active course first, then the rest. */
function Listed(
  props: CoursesProps & { parts: ListParts; searchState: LessonSearchState },
): JSX.Element {
  const { first, due, paths, next, asked = null, askedCourse, parts, searchState } = props;
  const { pages, more } = useCoursePages(first);
  const root = useRef<HTMLDivElement>(null);
  useFocusAdded(root, pages);
  const grouped = groupCourses([...pages.items, next, askedCourse], paths);
  const active = useActiveCourse(first, { ...grouped, bySoonest: parts.bySoonest }, asked);
  useFocusPicked(root, active.pickedHere);
  const showMore = (button: HTMLButtonElement): void => {
    active.hold();
    more(button);
  };
  const dueOf = (row: CourseRow): PathDue | undefined => {
    const day = due?.[row.key];
    return day === undefined ? dueOfRow(grouped.groups, row) : { at: day, overdue: false };
  };
  return (
    <div ref={root} className={parts.styles.listed}>
      {paths === null ? (
        <p className={ui.empty} role="status">
          Your learning paths could not load. Your courses are all here.
        </p>
      ) : null}
      <AssignedCourses
        {...grouped}
        active={active.row}
        dueOf={dueOf}
        onMakeActive={active.pick}
        moreToLoad={pages.cursor !== null}
        parts={parts}
        searchState={searchState}
        note={<ChoiceDoubt isUnsure={active.isUnsure} className={styles.doubt} />}
      />
      <MoreCourses pages={pages} more={showMore} />
      <Shown pages={pages} />
    </div>
  );
}

interface CourseScreenProps extends CoursesProps {
  Empty?: typeof NoCourses;
  title: string;
  className: string | undefined;
  parts: ListParts;
}

/** Search belongs to the course list and ends when the list goes away. */
function NonEmptyCourses({
  title,
  className,
  ...props
}: Omit<CourseScreenProps, 'Empty'>): JSX.Element {
  const [filter, onChange] = useState<CourseFilter>({ shown: 'all', query: '' });
  const found = useFoundLessons(filter);
  if (found.status === 'deactivated') {
    return <StaleLearnerState kind="deactivated" signInPath={null} signOutPath={null} />;
  }

  return (
    <div className={`${ui.pane} ${className}`}>
      <h1 className={ui.title}>{title}</h1>
      <Listed {...props} searchState={{ filter, onChange, found }} />
    </div>
  );
}

/** All the person's courses, or the welcome while there are none. */
export function CourseScreen({ Empty = NoCourses, ...props }: CourseScreenProps): JSX.Element {
  const coach = useCoach();
  if (hasNoCourses(props.first)) {
    return (
      <>
        <VisuallyHidden as="h1">{props.title}</VisuallyHidden>
        <Empty coach={coach} />
      </>
    );
  }
  return <NonEmptyCourses {...props} />;
}

const PARTS: ListParts = {
  styles,
  cards: styles.cards,
  shownFirst: 6,
  Filters: CourseFilters,
  List: CourseList,
  Step: PathCourse,
};

export const Courses = (props: CoursesProps): JSX.Element => (
  <CourseScreen {...props} title={MY_COURSES_TITLE} className={styles.courses} parts={PARTS} />
);
