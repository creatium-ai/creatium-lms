import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { countsToRecord } from '../../audit-courses.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../authoring.js';
import { settleCourse } from '../items/total.js';
import { allFilledIn, type HeldItems, recordLetGo, withoutFile } from './files.js';
import { copiedIn, type CopiedModule, type ItemAt, type SentModule } from './library.js';
import { countsOf, isUnchanged, type ModuleCounts, type ModulePlan, planModules } from './plan.js';
import { holdForItems } from './publish.js';
import { type ReadItem, type ReadModule, readModules, type ReadModules } from './read.js';
import { haveAllPages } from '../../lesson-pages/read.js';
import { withOwnPages } from './own-pages.js';
import { type MayOpenAt, overHttps, withLiveTools } from './tools.js';
import { nextRevision } from './revision.js';
import {
  canBeFirstItem,
  canBeItem,
  canBePublished,
  closedItem,
  DRAFT_ITEM_KINDS,
  type IncomingModule,
  type NamedItem,
} from './values.js';
import { divide, writePlan } from './write.js';

export interface SavedModules {
  courseId: string;
  /** The one the author started from. */
  revision: number;
  modules: SentModule[];
  /** The addresses this install opens a tool at. Left out: only https. */
  mayOpenAt?: MayOpenAt;
}

/**
 * `modules_changed`: someone saved after the author read them. `started`: the course was never
 * divided, and now cannot be. `not_an_item`: it plays something that is not an item yet.
 * `unknown`: an id is not one of this course's. `no_such_page`: a page is not the company's.
 */
export type SaveRefusal =
  | 'not_found'
  | 'modules_changed'
  | 'started'
  | 'not_an_item'
  | 'unknown'
  | 'kind_in_use'
  | 'not_launchable'
  | 'no_such_page';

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

function refusalBefore(
  course: CourseRow,
  { canChange, modules }: ReadModules,
  revision: number,
): SaveRefusal | undefined {
  if (revision !== course.modulesRevision) {
    return 'modules_changed';
  }
  if (canChange) {
    return undefined;
  }
  return modules.every(({ items }) => items.every(canBeFirstItem)) ? 'started' : 'not_an_item';
}

// One that was there before stays while the course is unpublished: its author can take it out.
const closedIn = ({ published }: CourseRow, { plan, modules }: Ready): NamedItem | undefined =>
  published ? closedItem(modules) : closedItem([{ items: plan.items.added }], DRAFT_ITEM_KINDS);

/** What is wrong with the modules as they would be, or nothing. */
async function refusalToWrite(
  tx: Transaction,
  course: CourseRow,
  ready: Ready,
): Promise<SaveModulesResult | undefined> {
  const { plan, modules } = ready;
  const closed = closedIn(course, ready);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  if (course.published && !canBePublished(modules)) {
    return { status: 'not_launchable' };
  }
  const hasPages = await haveAllPages(tx, course.organisationId, pagesOf(plan));
  return hasPages ? undefined : { status: 'no_such_page' };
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

/** What was sent, with what it copies from the library and the tools it opens. */
async function completed(
  tx: Transaction,
  organisationId: string,
  { modules: sent, mayOpenAt = overHttps }: SavedModules,
): Promise<CopiedModule[] | Extract<SaveModulesResult, { at: ItemAt }>> {
  const copied = await copiedIn(tx, organisationId, sent);
  if (!Array.isArray(copied)) {
    return { status: 'not_offered', at: copied };
  }
  return withLiveTools(tx, organisationId, copied, mayOpenAt);
}

async function saveInto(
  tx: Transaction,
  actor: AuditActor,
  course: CourseRow,
  saved: SavedModules,
): Promise<SaveModulesResult> {
  const current = await readModules(tx, course);
  const refused = refusalBefore(course, current, saved.revision);
  if (refused) {
    return { status: refused };
  }
  const complete = await completed(tx, course.organisationId, saved);
  if (!Array.isArray(complete)) {
    return complete;
  }
  const modules = asItems(course, current);
  const held = new Map(modules.flatMap(({ items }) => items).map((i) => [i.id, i]));
  const fileless = withoutFile(complete, held);
  if (fileless) {
    return { status: 'no_file', at: fileless };
  }
  const ready = prepare(modules, complete, held);
  if (typeof ready === 'string') {
    return { status: ready };
  }
  const unwritable = await refusalToWrite(tx, course, ready);
  if (unwritable) {
    return unwritable;
  }
  if (isUnchanged(ready.plan)) {
    return { status: 'saved', course: current, counts: null };
  }
  const written = await write(tx, course, await withOwnPages(tx, ready.plan), held);
  const counts = countsOf(ready.plan);
  const details = countsToRecord(counts);
  await recordAudit(tx, actor, { action: 'course.modules_changed', targetId: course.id, details });
  await recordLetGo(tx, actor, course.id, ready.plan, held);
  return { status: 'saved', ...written, counts };
}

/** Thrown to take back what a refused save wrote on its way, such as copies of library pages. */
class NotSaved extends Error {
  constructor(readonly result: SaveModulesResult) {
    super(result.status);
  }
}

/** Makes the modules of a course the ones sent: all of it, or nothing. */
export async function saveCourseModules(
  db: Database,
  actor: AuditActor,
  saved: SavedModules,
): Promise<SaveModulesResult> {
  try {
    return await db.transaction(async (tx) => {
      // Held to the end, and a launch asks for a share of the course: nobody starts an item or
      // saves another list between this look and the write.
      const course = await holdForItems(tx, actor.organisationId, saved.courseId);
      const result = course && (await saveInto(tx, actor, course, saved));
      if (result?.status !== 'saved') {
        throw new NotSaved(result ?? { status: 'not_found' });
      }
      return result;
    });
  } catch (error) {
    if (error instanceof NotSaved) {
      return error.result;
    }
    throw error;
  }
}
