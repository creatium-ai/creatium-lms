import { cutText } from '@open-lms/contracts';
import { LIBRARY_COPY } from '../_library/copy';
import { coursePath, type CourseCard } from '../_course/model';
import {
  COURSES_INTRO,
  COURSES_TITLE,
  LIST_COPY,
  OWN_COPY,
  PROGRESS_INTRO,
  PROGRESS_TITLE,
} from '../_copy/courses';
import { COURSES_PATH, OWN_PATH, PROGRESS_PATH } from './list-state';

/**
 * The places that list courses: to manage them, to manage those that open one thing of their own,
 * and to read how people are doing.
 */
export type AreaName = 'library' | 'own' | 'progress';

export interface Area {
  base: string;
  title: string;
  intro: string;
  canAdd: boolean;
  /** Its courses have a type to filter by. One made of modules has none. */
  hasTypes: boolean;
  /** From here one can go to the deleted ones. */
  leadsToDeleted: boolean;
  /** What is said when there are none at all. */
  empty: { title: string; body: string };
  hrefOf: (course: CourseCard) => string;
}

/** The report's address. `course` helps the page find the title, which the API lists by search. */
export const reportPath = ({ id, title }: Pick<CourseCard, 'id' | 'title'>): string =>
  `${PROGRESS_PATH}/${encodeURIComponent(id)}?${new URLSearchParams({ course: cutText(title, 100) })}`;

export const AREAS: Readonly<Record<AreaName, Area>> = {
  library: {
    base: COURSES_PATH,
    title: COURSES_TITLE,
    intro: COURSES_INTRO,
    canAdd: true,
    hasTypes: false,
    leadsToDeleted: true,
    empty: { title: LIST_COPY.emptyTitle, body: LIST_COPY.emptyBody },
    hrefOf: (course) => coursePath(course.id),
  },
  own: {
    base: OWN_PATH,
    title: LIBRARY_COPY.title,
    intro: OWN_COPY.intro,
    canAdd: false,
    hasTypes: true,
    leadsToDeleted: true,
    empty: { title: OWN_COPY.emptyTitle, body: OWN_COPY.emptyBody },
    hrefOf: (course) => coursePath(course.id),
  },
  progress: {
    base: PROGRESS_PATH,
    title: PROGRESS_TITLE,
    intro: PROGRESS_INTRO,
    canAdd: false,
    hasTypes: true,
    leadsToDeleted: false,
    empty: { title: LIST_COPY.emptyTitle, body: LIST_COPY.emptyReportBody },
    hrefOf: reportPath,
  },
};
