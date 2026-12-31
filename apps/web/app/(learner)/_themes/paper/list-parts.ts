import type { ComponentType, RefObject } from 'react';
import type { CourseRow } from '../../_courses/course-row';
import type { ShownOffer } from '../../_courses/offers';
import type { CourseFilter } from '../../_courses/filter-rows';
import type { PathDue, PathStep } from '../../_courses/path-groups';

/** What a card needs to know about which course is the active one. */
export interface Activity {
  active: CourseRow | undefined;
  onMakeActive: (row: CourseRow) => void;
}

export interface CourseFiltersProps {
  search?: RefObject<HTMLInputElement | null>;
  filter: CourseFilter;
  onChange: (filter: CourseFilter) => void;
  /** The company offers courses to enroll in, so there is one more choice. */
  hasOffers?: boolean;
}

export interface CourseListProps extends Activity {
  rows: readonly CourseRow[];
  /** After the person's own courses, those they can enroll in. */
  offers: readonly ShownOffer[];
  onEnroll: (id: string, button: HTMLElement) => void;
  dueOf: (row: CourseRow) => PathDue | undefined;
}

export interface StepProps extends Activity {
  step: PathStep;
}

/** What the page with all courses looks like in a theme. What it does is the same in each. */
export interface ListParts {
  /** The class names of the page, and of the cards in a learning path. */
  styles: Readonly<Record<string, string>>;
  cards: string | undefined;
  /** A path can hold fifty courses. The page starts with those that come next: two full rows. */
  shownFirst: number;
  /** The same as the theme's `opensOnSoonest`. */
  bySoonest?: boolean;
  Filters: ComponentType<CourseFiltersProps>;
  List: ComponentType<CourseListProps>;
  Step: ComponentType<StepProps>;
}
