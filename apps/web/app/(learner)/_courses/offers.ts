import type { CourseCatalog } from '@open-lms/contracts';
import { coursePath } from '../_ui/routes';
import type { CourseRow } from './course-row';
import { coverOf } from './cover';
import type { ListPage } from './use-list-pages';

/** A course the company offers and the person is not enrolled in. */
export interface CourseOffer {
  id: string;
  title: string;
  /** The address of its picture. */
  cover: string;
  /** Only who has its code may join. */
  needsCode?: true;
}

export interface OfferList extends ListPage<CourseOffer> {
  /** Some course can be joined with a code. */
  hasCodes?: true;
}

/** On the button of each course to join, to find the first of them. */
export const ENROLL = 'data-enroll';

export const NO_OFFERS: OfferList = { items: [], nextCursor: null };

export const offersOf = ({ items, nextCursor, hasCodes }: CourseCatalog): OfferList => ({
  items: items.map((course) => ({
    id: course.id,
    title: course.title,
    cover: coverOf(course),
    ...(course.needsCode && { needsCode: true as const }),
  })),
  nextCursor,
  ...(hasCodes && { hasCodes }),
});

/** A row carries an existing enrollment. A refusal means the account needs attention. */
export type EnrollAnswer = CourseRow | 'enrolled' | 'unavailable' | 'failed' | 'refused';
export type Enroll = (courseId: string) => Promise<EnrollAnswer>;

export interface ShownOffer extends CourseOffer {
  state: 'waiting' | 'failed' | 'unavailable' | null;
  /** The person's own course, once they enrolled. It keeps its place until the page loads again. */
  row: CourseRow | null;
  /** They enrolled before they chose what to show now, so "Not enrolled" has it no more. */
  isOld: boolean;
}

/** The course they enrolled in just now, as every other course nobody started. */
export const rowOfOffer = ({ id, title, cover }: CourseOffer): CourseRow => ({
  key: id,
  courseId: id,
  title,
  cover,
  href: coursePath(id),
  access: null,
  kind: null,
  duration: null,
  state: 'not_started',
  percent: null,
  completedAt: null,
  added: 0,
  dueAt: null,
});

/** The active course stands with the person's other courses, also when they joined it just now. */
export function withActive(
  singles: readonly CourseRow[],
  offers: readonly ShownOffer[],
  active: CourseRow | undefined,
): { singles: CourseRow[]; offers: ShownOffer[] } {
  const isActive = ({ id }: ShownOffer): boolean => id === active?.courseId;
  return {
    singles: [...singles, ...offers.filter(isActive).flatMap(({ row }) => row ?? [])],
    offers: offers.filter((offer) => !isActive(offer)),
  };
}
