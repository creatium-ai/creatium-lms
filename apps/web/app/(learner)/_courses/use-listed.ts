import type { RefObject } from 'react';
import type { CoursesProps } from '../_themes/types';
import type { CourseRow } from './course-row';
import { withActive } from './offers';
import { dueOfRow, groupCourses, type PathDue } from './path-groups';
import { useActiveCourse } from './use-active-course';
import { useCoursePages } from './use-course-pages';
import { useOffers } from './use-offers';

interface ListedGiven extends CoursesProps {
  root: RefObject<HTMLElement | null>;
  bySoonest?: boolean;
}

/** What the page with all courses lists, in every theme: the person's own and those to join. */
export function useListed(props: ListedGiven) {
  const { root, first, due, paths, next, asked = null, askedCourse, bySoonest } = props;
  const { pages, more } = useCoursePages(first);
  const own = [...pages.items, next, askedCourse];
  const grouped = groupCourses(own, paths);
  const offered = useOffers({ root, offers: props.offers, enroll: props.enroll, own });
  const { joined } = offered;
  const active = useActiveCourse(first, { ...grouped, joined, bySoonest }, asked);
  return {
    pages,
    offered,
    active,
    lists: {
      groups: grouped.groups,
      ...withActive(grouped.singles, offered.shown, active.row),
    },
    showMore: (button: HTMLButtonElement): void => {
      active.hold();
      more(button);
    },
    dueOf: (row: CourseRow): PathDue | undefined => {
      const day = due?.[row.key];
      return day === undefined ? dueOfRow(grouped.groups, row) : { at: day, overdue: false };
    },
  };
}
