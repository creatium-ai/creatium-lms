import { type ShownChange } from '@open-lms/contracts';
import { type ChangeKind, type ChangeOf } from '../../draft-courses/by.js';
import { type CourseNow } from '../../draft-courses/course-now.js';
import { type Reader } from './by.js';
import { showDetails } from './details.js';
import { showLesson, showModule, showNewLink, showNewModule } from './outline.js';
import { showNewPage, showPage } from './pages.js';

type Show = {
  [Kind in ChangeKind]: (
    now: CourseNow,
    change: ChangeOf<Kind>,
    by: Reader,
  ) => ShownChange | Promise<ShownChange>;
};

const SHOW: Show = {
  details: showDetails,
  new_module: showNewModule,
  module: showModule,
  new_page_lesson: showNewPage,
  new_link_lesson: showNewLink,
  lesson: showLesson,
  page: showPage,
};

/**
 * What a change does to the course as it is now, old and new. Throws when it no longer fits: the
 * course is not what the change was made from, or what it names is gone.
 */
export const showChange = async <Kind extends ChangeKind>(
  by: Reader,
  now: CourseNow,
  change: ChangeOf<Kind> & { kind: Kind },
): Promise<ShownChange> => SHOW[change.kind](now, change, by);
