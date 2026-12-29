import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { countsToRecord } from '../../audit-courses.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../authoring.js';
import { settleCourse } from '../items/total.js';
import { recordLetGo, withoutFile } from './files.js';
import { copiedIn, type CopiedModule, type ItemAt, type SentModule } from './library.js';
import { countsOf, isUnchanged, type ModuleCounts, type ModulePlan, planModules } from './plan.js';
import { allFilledIn, type HeldItems } from './fill.js';
import { holdForItems } from './publish.js';
import { type ReadItem, type ReadModule, readModules, type ReadModules } from './read.js';
import { haveAllPages } from '../../lesson-pages/read.js';
import { haveAllPackages } from './own-packages.js';
import { withOwnPages } from './own-pages.js';
import { type MayOpenAt, overHttps, withLiveTools } from './tools.js';
import { nextRevision } from './revision.js';
import {
  canBeFirstItem,
  canBeItem,
  canBePublished,
  closedItem,
  type IncomingModule,
  type NamedItem,
} from './values.js';
import { divide, writePlan } from './write.js';

export interface SavedModules {
  courseId: string;
  /** The one the author started from. */
  revision: number;
  modules: SentModule[];
  /** Whether the author saw a published course. Left out: not known, so nothing is refused. */
  wasPublished?: boolean;
  /** The addresses this install opens a tool at. Left out: only https. */
  mayOpenAt?: MayOpenAt;
}

/**
 * `modules_changed`: someone saved after the author read them. `published_meanwhile`: the author
 * saw a draft, and learners would get this at once. `started`: the course was never divided, and
 * now cannot be. `not_an_item`: it plays something that is not an item yet. `unknown`: an id is not
 * one of this course's. `no_such_page`: a page is not the company's. `no_package`: an item was sent
 * as a package and none was uploaded to it.
 */
export type SaveRefusal =
  | 'not_found'
  | 'modules_changed'
  | 'published_meanwhile'
  | 'started'
  | 'not_an_item'
  | 'unknown'
  | 'kind_in_use'
  | 'not_launchable'
  | 'no_such_page'
  | 'no_package';

/**
 * `counts` is null when the list was the same as before, so nothing was written. `finished` is how
 * many people the new list finished, left out when nobody. `no_such_tool`: the tool of that item is
 * not registered, or was removed. `tool_not_openable`: that item would open it at an address that
 * `mayOpenAt` refuses.
 */
export type SaveModulesResult =
  | { status: 'saved'; course: ReadModules; counts: ModuleCounts | null; finished?: number }
  | { status: 'not_openable'; item: NamedItem }
  /** `no_file`: this item was sent to keep an uploaded video, and has none. */
  | { status: 'not_offered' | 'no_file' | 'no_such_tool' | 'tool_not_openable'; at: ItemAt }
  | { status: SaveRefusal };

type HeldModule = Omit<ReadModule, 'items'> & { items: ReadItem[] };

interface Ready {
  plan: ModulePlan;
  modules: IncomingModule[];
}

/** What is there, as items can be. What a course without modules plays cannot always be one. */
const asItems = (course: CourseRow, { modules }: ReadModules): HeldModule[] =>
  modules.map((module) => ({
    ...module,
    items: module.items.filter((item): item is ReadItem => course.hasModules || canBeItem(item)),
  }));

/** Compares what was sent with what is there. Nothing is written yet. */
function prepare(
  current: readonly HeldModule[],
  sent: readonly CopiedModule[],
  held: HeldItems,
): Ready | 'unknown' | 'kind_in_use' {
  const modules = allFilledIn(sent, held);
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
  return kindFixed ? 'kind_in_use' : { plan, modules };
}

const pagesOf = ({ items }: ModulePlan): string[] =>
  [...items.added, ...items.changed].flatMap(({ pageId }) => pageId ?? []);

/** Why what an item names cannot be played. */
async function missingFor(
  tx: Transaction,
  { published }: CourseRow,
  { plan, modules }: Ready,
  held: HeldItems,
): Promise<SaveRefusal | undefined> {
  if (published && !canBePublished(modules)) {
    return 'not_launchable';
  }
  const playedBefore = (id: string) => held.get(id)?.kind === 'scorm';
  return (await haveAllPackages(tx, plan.items, playedBefore)) ? undefined : 'no_package';
}

function refusalBefore(
  course: CourseRow,
  { canChange, modules }: ReadModules,
  { revision, wasPublished }: SavedModules,
): SaveRefusal | undefined {
  if (revision !== course.modulesRevision) {
    return 'modules_changed';
  }
  if (wasPublished === false && course.published) {
    return 'published_meanwhile';
  }
  if (canChange) {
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
  const started = [...held.values()].filter((item) => item.started).map(({ id }) => id);
  await writePlan(tx, course, plan, new Set(started));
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

/** What was sent, with what it copies from the library and the tools it opens. */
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

// One that was there before stays while the course is unpublished: its author can take it out.
const closedIn = ({ published }: CourseRow, { plan, modules }: Ready): NamedItem | undefined =>
  published ? closedItem(modules) : closedItem([{ items: plan.items.added }]);

/** Undefined when it names a page that is not the company's, or that the sweep just took. */
const withItsPages = async (tx: Transaction, { organisationId }: CourseRow, plan: ModulePlan) =>
  (await haveAllPages(tx, organisationId, pagesOf(plan))) ? withOwnPages(tx, plan) : undefined;

/** The plan with a page of its own for each item, or why it cannot be written. */
const playable = async (
  tx: Transaction,
  course: CourseRow,
  ready: Ready,
  held: HeldItems,
): Promise<ModulePlan | SaveRefusal> =>
  // The pages last: they are copied there, and a refusal after that would leave a copy behind.
  (await missingFor(tx, course, ready, held)) ??
  (await withItsPages(tx, course, ready.plan)) ??
  'no_such_page';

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
  const closed = closedIn(course, ready);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  const plan = await playable(tx, course, ready, held);
  if (typeof plan === 'string') {
    return { status: plan };
  }
  if (isUnchanged(plan)) {
    return { status: 'saved', course: current, counts: null };
  }
  const written = await write(tx, course, plan, held);
  const counts = countsOf(plan);
  await recordChange(tx, actor, course.id, counts);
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
