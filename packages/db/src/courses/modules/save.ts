import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { countsToRecord } from '../../audit-courses.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../authoring.js';
import { settleNewForms } from '../collections/new-form.js';
import { settleCourse } from '../items/total.js';
import { cancelDatesOf } from '../sessions/gone.js';
import { recordLetGo, withoutFile } from './files.js';
import { copiedIn, type CopiedModule, type ItemAt } from './library.js';
import { countsOf, isUnchanged, type ModuleCounts, type ModulePlan, planModules } from './plan.js';
import { allFilledIn, type HeldItems } from './fill.js';
import { holdForItems } from './publish.js';
import { type ReadItem, type ReadModule, readModules, type ReadModules } from './read.js';
import { withOwnPages } from './own-pages.js';
import { breaksPoll, breaksReviews } from './answered-poll.js';
import {
  refusalOfGroups,
  refusalOfItems,
  refusalOfOpening,
  refusalOfPackages,
  refusalOfParts,
  refusalOfSkills,
} from './refusals.js';
import { overHttps, withLiveTools } from './tools.js';
import { refusalOfQuestions } from './questions.js';
import { nextRevision } from './revision.js';
import { requireSeenTitles } from './seen-titles.js';
import { canBeFirstItem, canBeItem, type IncomingModule } from './values.js';
import { divide, writePlan } from './write.js';
import { type SavedModules, type SaveModulesResult, type SaveRefusal } from './save-types.js';

export type { SavedModules, SaveModulesResult, SaveRefusal } from './save-types.js';

type HeldModule = Omit<ReadModule, 'items'> & { items: ReadItem[] };

export interface Ready {
  plan: ModulePlan;
  modules: IncomingModule[];
}

/** What is there, as items can be. What a course without modules plays cannot always be one. */
const asItems = (course: CourseRow, { modules }: ReadModules): HeldModule[] =>
  modules.map((module) => ({
    ...module,
    items: module.items.filter((item): item is ReadItem => course.hasModules || canBeItem(item)),
  }));

function prepare(
  current: readonly HeldModule[],
  sent: readonly CopiedModule[],
  held: HeldItems,
): Ready | 'unknown' | 'kind_in_use' | 'poll_answered' | 'reviews_begun' {
  const modules = allFilledIn(sent, held, current);
  // The one part of a course that was never divided gets its name now, which is a change.
  const stored = current.map((module) => ({ ...module, title: module.title ?? '' }));
  const plan = modules && planModules(stored, modules);
  if (!plan || 'unknown' in plan) {
    return 'unknown';
  }
  const kindFixed = plan.items.changed.some(({ id, kind }) => {
    const item = held.get(id);
    return item?.started === true && item.kind !== kind;
  });
  if (kindFixed) {
    return 'kind_in_use';
  }
  if (plan.items.changed.some((item) => breaksPoll(item, held))) {
    return 'poll_answered';
  }
  return plan.items.changed.some((item) => breaksReviews(item, held))
    ? 'reviews_begun'
    : { plan, modules };
}

function refusalBefore(
  course: CourseRow,
  { canChange, modules }: ReadModules,
  { revision, wasPublished, modules: sent }: SavedModules,
): SaveRefusal | undefined {
  if (revision !== course.modulesRevision) {
    return 'modules_changed';
  }
  if (wasPublished === false && course.published) {
    return 'published_meanwhile';
  }
  if (canChange) {
    requireSeenTitles(sent, modules);
    return undefined;
  }
  return modules.every(({ items }) => items.every(canBeFirstItem)) ? 'started' : 'not_an_item';
}

async function write(
  tx: Transaction,
  course: CourseRow,
  plan: ModulePlan,
  held: HeldItems,
): Promise<{ course: ReadModules; finished?: number }> {
  if (!course.hasModules) {
    await divide(tx, course, held.get(course.id));
  }
  await writePlan(tx, course, plan);
  await settleNewForms(tx, plan.items.changed, held);
  const finished = course.published ? await settleCourse(tx, course.id) : 0;
  const saved = await readModules(tx, await nextRevision(tx, course.id));
  return { course: saved, ...(finished > 0 && { finished }) };
}

const recordChange = (tx: Transaction, actor: AuditActor, id: string, counts: ModuleCounts) =>
  recordAudit(tx, actor, {
    action: 'course.modules_changed',
    targetId: id,
    details: countsToRecord(counts),
  });

async function completed(
  tx: Transaction,
  { organisationId, id }: AuditActor,
  { modules: sent, mayOpenAt = overHttps }: SavedModules,
  held: HeldItems,
): Promise<CopiedModule[] | Extract<SaveModulesResult, { at: ItemAt }>> {
  const copied = await copiedIn(tx, organisationId, sent);
  if (!Array.isArray(copied)) {
    return { status: 'not_offered', at: copied };
  }
  const at = withoutFile(copied, held);
  return at
    ? { status: 'no_file', at }
    : withLiveTools(tx, { organisationId, userId: id, held }, copied, mayOpenAt);
}

const playable = async (tx: Transaction, course: CourseRow, ready: Ready, held: HeldItems) =>
  refusalOfItems(course, ready) ??
  (await refusalOfSkills(tx, course, ready)) ??
  (await refusalOfQuestions(tx, course, ready, held)) ??
  (await refusalOfGroups(tx, course, ready)) ??
  (await refusalOfPackages(tx, course, ready, held)) ??
  (await refusalOfParts(tx, course, ready, held)) ??
  // The pages last: they are copied there, and a refusal after that would leave a copy behind.
  (await withOwnPages(tx, ready.plan)) ?? { status: 'no_such_page' as const };

async function saveInto(
  tx: Transaction,
  actor: AuditActor,
  course: CourseRow,
  saved: SavedModules,
): Promise<SaveModulesResult> {
  const current = await readModules(tx, course);
  const refused = refusalBefore(course, current, saved);
  if (refused) {
    return { status: refused };
  }
  const modules = asItems(course, current);
  const held = new Map(modules.flatMap(({ items }) => items).map((i) => [i.id, i]));
  const complete = await completed(tx, actor, saved, held);
  if (!Array.isArray(complete)) {
    return complete;
  }
  const ready = prepare(modules, complete, held);
  if (typeof ready === 'string') {
    return { status: ready };
  }
  const plan =
    (await refusalOfOpening(tx, course, ready, { before: modules, sees: saved.sees })) ??
    (await playable(tx, course, ready, held));
  if ('status' in plan) {
    return plan;
  }
  if (isUnchanged(plan)) {
    return { status: 'saved', course: current, counts: null };
  }
  const written = await write(tx, course, plan, held);
  const counts = countsOf(plan);
  await recordChange(tx, actor, course.id, counts);
  await cancelDatesOf(tx, actor, { ...course, courseId: course.id }, plan.items.removed);
  await recordLetGo(tx, actor, course.id, plan, held);
  return { status: 'saved', ...written, counts };
}

/** Makes the modules of a course the ones sent: all of it, or nothing. */
export const saveCourseModules = (
  db: Database,
  actor: AuditActor,
  saved: SavedModules,
): Promise<SaveModulesResult> =>
  db.transaction(async (tx) => {
    // Held to the end, and a launch asks for a share of the course: nobody starts an item or saves
    // another list between this look and the write.
    const course = await holdForItems(tx, actor.organisationId, saved.courseId);
    return course ? saveInto(tx, actor, course, saved) : { status: 'not_found' };
  });
