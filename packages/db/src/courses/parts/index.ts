import { type AuditActor, type Transaction } from '../../audit.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../content-values.js';
import { type Opening } from '../items/opening.js';
import { overHttps, type MayOpenAt } from '../modules/tools.js';
import { holdForItems } from '../modules/publish.js';
import { readModules, type ReadModules } from '../modules/read.js';
import { type NamedItem } from '../modules/values.js';
import { bothRules } from '../people-rules/both.js';
import { refusalOfParts } from './refusals.js';
import { holdSource, partsOf, type SourceModule } from './source.js';
import { addParts, OrderedPackageError } from './write.js';

export interface CourseParts {
  /** The course that gets them, as it was seen. */
  courseId: string;
  revision: number;
  wasPublished: boolean;
  /** The module that single lessons go in. */
  moduleId: string;
  /** The course they are taken from, as it was seen. It stays as it is. */
  fromCourseId: string;
  fromRevision: number;
  /** Modules taken with all their lessons. */
  moduleIds: readonly string[];
  /** Single lessons. One that is in a module of `moduleIds` comes along once. */
  itemIds: readonly string[];
  /** The addresses this install opens a tool at. Left out: only https. */
  mayOpenAt?: MayOpenAt;
}

/**
 * `modules_changed` and `source_changed`: someone saved one of the two courses after it was read.
 * `source_not_found`: the company has no such course to take from, or has deleted it. `no_place`:
 * the module is not in the course. `rules_apart`: a lesson and its module are for some people each, by
 * rules that do not fit in one, so the lesson cannot leave its module.
 */
export type PartsRefusal =
  | 'not_found'
  | 'modules_changed'
  | 'published_meanwhile'
  | 'no_place'
  | 'source_not_found'
  | 'source_changed'
  | 'rules_apart'
  | 'modules_full'
  | 'module_full'
  | 'course_full'
  | 'required_lesson'
  | 'not_launchable'
  | 'ordered_package_already_in_course'
  | 'no_package';

export type PartsResult =
  | { status: 'added'; course: ReadModules }
  | { status: 'not_openable' | 'tool_removed'; item: NamedItem }
  | { status: PartsRefusal };

/** What was chosen, in the order of the course it is in. */
export interface Chosen {
  from: Pick<CourseRow, 'id' | 'hasModules'>;
  modules: SourceModule[];
  /** One of a hidden module stays out of sight where it goes. */
  lessons: SourceModule['items'];
}

const isLater = (one: Opening, other: Opening): boolean =>
  (one.opensAt !== null && other.opensAt !== null && one.opensAt > other.opensAt) ||
  (one.opensAfterDays !== null &&
    other.opensAfterDays !== null &&
    one.opensAfterDays > other.opensAfterDays);

/**
 * A lesson taken without its module opens as it did: on the later of the two days, after what it
 * waits for or else its module, and for who meets the rules of both. A day and a number of days cannot be
 * compared, and then its own counts.
 */
const openingIn = (module: Opening, item: Opening): Opening => {
  const hasOwn = item.opensAt !== null || item.opensAfterDays !== null;
  const { opensAt, opensAfterDays } = hasOwn && !isLater(module, item) ? item : module;
  const opensWhen = item.opensWhen ?? module.opensWhen;
  return {
    opensAt,
    opensAfterDays,
    opensWhen,
    opensFor: bothRules(item.opensFor, module.opensFor) ?? null,
  };
};

/** `source_changed`: something chosen is not in the course. */
function chosenOf(
  from: CourseRow,
  modules: readonly SourceModule[],
  { moduleIds, itemIds }: Pick<CourseParts, 'moduleIds' | 'itemIds'>,
): Chosen | 'source_changed' | 'rules_apart' {
  const wanted = new Set([...moduleIds, ...itemIds]);
  const known = new Set(modules.flatMap(({ id, items }) => [id, ...items.map((item) => item.id)]));
  if (wanted.size === 0 || [...wanted].some((id) => !known.has(id))) {
    return 'source_changed';
  }
  const whole = new Set(moduleIds);
  const single = new Set(itemIds);
  const alone = modules
    .filter(({ id }) => !whole.has(id))
    .flatMap((module) =>
      module.items.filter(({ id }) => single.has(id)).map((item) => ({ module, item })),
    );
  if (alone.some(({ module, item }) => bothRules(item.opensFor, module.opensFor) === undefined)) {
    return 'rules_apart';
  }
  return {
    from,
    modules: modules.filter(({ id }) => whole.has(id)),
    lessons: alone.map(({ module, item }) => ({
      ...item,
      hidden: item.hidden || module.hidden,
      ...openingIn(module, item),
    })),
  };
}

function refusalOfCourse(course: CourseRow, asked: CourseParts): PartsRefusal | undefined {
  if (course.modulesRevision !== asked.revision) {
    return 'modules_changed';
  }
  return course.published && !asked.wasPublished ? 'published_meanwhile' : undefined;
}

async function chosenFrom(
  tx: Transaction,
  { organisationId }: AuditActor,
  asked: CourseParts,
): Promise<Chosen | PartsRefusal> {
  const isItself = asked.fromCourseId === asked.courseId;
  const source = isItself ? undefined : await holdSource(tx, organisationId, asked.fromCourseId);
  if (!source) {
    return 'source_not_found';
  }
  if (source.modulesRevision !== asked.fromRevision) {
    return 'source_changed';
  }
  return chosenOf(source, await partsOf(tx, source), asked);
}

// `holdForItems` takes the lock of the company before any course. So two authors who copy in opposite
// directions go one after the other, and the order of the two courses does not matter.
async function add(tx: Transaction, actor: AuditActor, asked: CourseParts): Promise<PartsResult> {
  const course = await holdForItems(tx, actor.organisationId, asked.courseId);
  if (!course) {
    return { status: 'not_found' };
  }
  const stale = refusalOfCourse(course, asked);
  if (stale) {
    return { status: stale };
  }
  const chosen = await chosenFrom(tx, actor, asked);
  if (typeof chosen === 'string') {
    return { status: chosen };
  }
  const { modules } = await readModules(tx, course);
  const into = { course, modules, moduleId: asked.moduleId };
  const refused = await refusalOfParts(tx, into, chosen, asked.mayOpenAt ?? overHttps);
  return refused ?? { status: 'added', course: await addParts(tx, actor, into, chosen) };
}

/**
 * Copies modules and single lessons of one course of the company into another: all of them, or
 * nothing. Modules go after the last one, and single lessons at the end of `moduleId`. From then on
 * a change in either course does not reach the other. Nothing of the learners comes along. An
 * uploaded file is not stored twice, and a page is copied, as for a whole course.
 */
export async function addCourseParts(
  db: Database,
  actor: AuditActor,
  asked: CourseParts,
): Promise<PartsResult> {
  try {
    return await db.transaction((tx) => add(tx, actor, asked));
  } catch (error) {
    if (error instanceof OrderedPackageError) {
      return { status: error.status };
    }
    throw error;
  }
}
