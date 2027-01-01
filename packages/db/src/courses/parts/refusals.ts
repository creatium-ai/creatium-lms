import { type Transaction } from '../../audit.js';
import { MAX_COURSE_ITEMS, MAX_COURSE_MODULES, MAX_MODULE_ITEMS } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { shownIn } from '../items/shown.js';
import { notForLearners } from '../modules/for-learners.js';
import { type ReadModule } from '../modules/read.js';
import { type MayOpenAt } from '../modules/tools.js';
import { closedItem } from '../modules/values.js';
import { type Chosen, type PartsRefusal, type PartsResult } from './index.js';

/** The course that gets the parts, as it is held. */
export interface Into {
  course: CourseRow;
  modules: readonly ReadModule[];
  /** Where single lessons go. */
  moduleId: string;
}

const itemsOf = ({ modules, lessons }: Chosen) => [
  ...modules.flatMap(({ items }) => items),
  ...lessons,
];

function noRoom({ course, modules, moduleId }: Into, chosen: Chosen): PartsRefusal | undefined {
  const home = course.hasModules ? modules.find(({ id }) => id === moduleId) : undefined;
  if (!home) {
    return 'no_place';
  }
  if (modules.length + chosen.modules.length > MAX_COURSE_MODULES) {
    return 'modules_full';
  }
  if (home.items.length + chosen.lessons.length > MAX_MODULE_ITEMS) {
    return 'module_full';
  }
  const held = modules.flatMap(({ items }) => items).length;
  return held + itemsOf(chosen).length > MAX_COURSE_ITEMS ? 'course_full' : undefined;
}

/** Whether learners would see lessons and none of them would count. */
function isAllOptional({ modules, moduleId }: Into, chosen: Chosen): boolean {
  const home = modules.find(({ id }) => id === moduleId);
  const added = { hidden: home?.hidden, items: chosen.lessons };
  const shown = shownIn<{ hidden?: boolean; optional?: boolean }>([
    ...modules,
    ...chosen.modules,
    added,
  ]);
  return shown.length > 0 && shown.every(({ optional }) => optional);
}

/** Refuses what does not fit, and lessons that nobody could open or finish. */
export async function refusalOfParts(
  tx: Transaction,
  into: Into,
  chosen: Chosen,
  mayOpenAt: MayOpenAt,
): Promise<Exclude<PartsResult, { status: 'added' }> | undefined> {
  const full = noRoom(into, chosen);
  if (full) {
    return { status: full };
  }
  const items = itemsOf(chosen);
  const closed = closedItem([{ items }]);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  if (isAllOptional(into, chosen)) {
    return { status: 'required_lesson' };
  }
  return into.course.published ? notForLearners(tx, items, mayOpenAt) : undefined;
}
