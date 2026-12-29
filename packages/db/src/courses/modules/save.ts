import { haveSkills } from '../../assessment-skills.js';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { countsToRecord } from '../../audit-courses.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../authoring.js';
import { settleCourse } from '../items/total.js';
import { recordLetGo, withoutFile } from './files.js';
import { copiedIn, type CopiedModule, type ItemAt } from './library.js';
import { countsOf, isUnchanged, type ModuleCounts, type ModulePlan, planModules } from './plan.js';
import { allFilledIn, type HeldItems } from './fill.js';
import { holdForItems } from './publish.js';
import { type ReadItem, type ReadModule, readModules, type ReadModules } from './read.js';
import { haveAllPages } from '../../lesson-pages/read.js';
import { haveAllPackages } from './own-packages.js';
import { withOwnPages } from './own-pages.js';
import { overHttps, withLiveTools } from './tools.js';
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
import { type SavedModules, type SaveModulesResult, type SaveRefusal } from './save-types.js';

export type { SavedModules, SaveModulesResult, SaveRefusal } from './save-types.js';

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

async function missingFor(
  tx: Transaction,
  { published, organisationId }: CourseRow,
  { plan, modules }: Ready,
  held: HeldItems,
): Promise<SaveRefusal | undefined> {
  if (published && !canBePublished(modules)) {
    return 'not_launchable';
  }
  if (!(await haveSkills(tx, organisationId, [...plan.items.added, ...plan.items.changed]))) {
    return 'no_such_skill';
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
