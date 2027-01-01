import type { RefObject } from 'react';
import { notYetIn } from '../../_ui/not-yet-in';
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

/** Whose next page "Show more" reads. With all courses shown, their own come first. */
export type MoreOf = 'all' | 'own' | 'offers';

/** What the page with all courses lists, in every theme: the person's own and those to join. */
export function useListed(props: ListedGiven) {
  const { root, first, due, paths, next, asked = null, askedCourse, bySoonest } = props;
  const { pages, more } = useCoursePages(first);
  // The separately loaded choices stand in only until their page arrives.
  const extra = [next, askedCourse].filter((course) => course !== null && course !== undefined);
  const own = [...pages.items, ...notYetIn(pages.items, extra, (item) => item.course.id)];
  const grouped = groupCourses(own, paths);
  const offered = useOffers({ root, offers: props.offers, enroll: props.enroll, own });
  const { joined } = offered;
  const active = useActiveCourse(first, { ...grouped, joined, bySoonest }, asked);
  const ownMore = (button: HTMLButtonElement): void => {
    active.hold();
    more(button);
  };
  return {
    pages,
    offered,
    active,
    lists: {
      groups: grouped.groups,
      ...withActive(grouped.singles, offered.shown, active.row),
    },
    moreOf: (which: MoreOf) =>
      which === 'offers' || (which === 'all' && pages.cursor === null)
        ? { pages: offered.pages, more: offered.more }
        : { pages, more: ownMore },
    dueOf: (row: CourseRow): PathDue | undefined => {
      const day = due?.[row.key];
      return day === undefined ? dueOfRow(grouped.groups, row) : { at: day, overdue: false };
    },
  };
}
