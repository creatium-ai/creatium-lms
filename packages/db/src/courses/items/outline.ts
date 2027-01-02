import { and, asc, eq, sql } from 'drizzle-orm';
import { seenAddon, type SeenAddon } from '../../addons/seen.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type AttemptState } from '../attempt-state.js';
import { type CourseKindName } from '../authoring.js';
import { type LinkActivityName, type LinkOpeningName } from '../content-values.js';
import { type LaunchRequest } from '../launch.js';
import {
  completionOf,
  findMyCourse,
  linkHostOf,
  type ItemCounts,
  type LearnerCompletion,
  type MyCourse,
  type MyCourseResult,
} from '../my-course.js';
import { attemptStateOf } from '../state-of-attempt.js';
import { videoBeforeOf, type VideoBefore } from '../video-before.js';
import { currentPackage, ownRun, orderColumns, type OrderedLesson } from '../scorm/order.js';
import { type LearnerState, type LessonBefore, rulesOf, waitingIn, stateOf } from './in-order.js';
import { markedLesson } from './marked.js';
import { closedUntil } from './opening.js';
import { rulesIn } from './rules-in.js';
import { isShown, THE_ITEM } from './shown.js';

const { attempts, courseItems, courseModules, courses, enrolments } = schema;
const { scormPackages, scormAttempts } = schema;

/** An item as its learner sees it before opening it. The address comes only with a launch. */
export interface MyItem {
  optional?: boolean;
  id: string;
  title: string;
  description: string | null;
  /** Shown before it. Left out when there is none. */
  textAbove?: string;
  kind: CourseKindName;
  durationSeconds: number | null;
  linkHost: string | null;
  /** Left out unless it opens an add-on. */
  addon?: SeenAddon;
  /** What a link is, and where it opens. Left out for a plain web page in a new tab. */
  activity?: LinkActivityName;
  openIn?: LinkOpeningName;
  completion: LearnerCompletion;
  /** There are words around its package. */
  hasPage?: boolean;
  video?: VideoBefore;
  state: LearnerState;
  hasPrerequisites?: boolean;
  opensAfter?: LessonBefore;
  /** Only without an enrolment: when it would open for a learner who starts now. */
  opensAt?: string;
  attempt: AttemptState | null;
}

export interface MyModule {
  id: string;
  title: string | null;
  /** Shown after its last lesson. Left out when there is none. */
  textBelow?: string;
  items: MyItem[];
}

export interface MyOutline {
  course: MyCourse;
  itemCounts: ItemCounts;
  modules: MyModule[];
}

export type MyOutlineResult =
  { status: 'found'; outline: MyOutline } | Exclude<MyCourseResult, { status: 'found' }>;

type ItemRow = typeof courseItems.$inferSelect;
type AttemptRecord = typeof attempts.$inferSelect;

const toMyItem = (
  item: ItemRow,
  attempt: AttemptRecord | null,
  { addon, marked }: { addon: SeenAddon | null; marked: boolean },
): MyItem => ({
  id: item.id,
  ...(item.optional && { optional: true }),
  title: item.title,
  description: item.description,
  ...(item.textAbove !== null && { textAbove: item.textAbove }),
  kind: item.kind,
  durationSeconds: item.durationSeconds,
  linkHost: linkHostOf(item),
  ...(addon && { addon }),
  ...(item.activity === null ? {} : { activity: item.activity }),
  ...(item.openIn === 'tab' ? {} : { openIn: item.openIn }),
  completion: completionOf(item),
  ...(item.kind === 'scorm' && item.pageId !== null ? { hasPage: true } : {}),
  ...videoBeforeOf(item, attempt),
  state: stateOf(attempt, marked),
  attempt: attemptStateOf(attempt),
});

const toMyModule = ({
  id,
  title,
  textBelow,
}: Pick<typeof courseModules.$inferSelect, 'id' | 'title' | 'textBelow'>): MyModule => ({
  ...{ id, title, items: [] },
  ...(textBelow !== null && { textBelow }),
});

/** The modules with, on each lesson that has to wait, what it opens after. */
function inOrder(modules: readonly MyModule[], waiting: Map<string, LessonBefore>): MyModule[] {
  const withBefore = (item: MyItem): MyItem => {
    const opensAfter = waiting.get(item.id);
    return opensAfter ? { ...item, opensAfter } : item;
  };
  return modules.map((module) => ({ ...module, items: module.items.map(withBefore) }));
}

const theirMark = (enrolmentId: string) => markedLesson(sql`${enrolmentId}::uuid`, courseItems.id);

/** Each lesson of a course that learners see, with how far an enrolment is in it. Without one nothing is started. */
async function rowsOf(
  db: Database,
  { courseId, enrolmentId }: { courseId: string; enrolmentId: string | null },
) {
  const isTheirs = enrolmentId === null ? sql`false` : eq(attempts.enrolmentId, enrolmentId);
  const isTheirEnrolment = enrolmentId === null ? sql`false` : eq(enrolments.id, enrolmentId);
  return db
    .select({
      ...orderColumns(await rulesIn(db, courseId)),
      module: {
        id: courseModules.id,
        title: courseModules.title,
        textBelow: courseModules.textBelow,
      },
      isInOrder: courses.inOrder,
      opensAt: closedUntil(THE_ITEM, sql`enrolments`),
      item: courseItems,
      attempt: attempts,
      addon: seenAddon(courseItems.ltiToolId),
      marked: enrolmentId === null ? sql<boolean>`false` : theirMark(enrolmentId),
    })
    .from(courseModules)
    .innerJoin(courses, eq(courses.id, courseModules.courseId))
    .leftJoin(
      courseItems,
      and(
        eq(courseItems.moduleId, courseModules.id),
        eq(courseItems.courseId, courseModules.courseId),
        isShown(THE_ITEM),
      ),
    )
    .leftJoin(enrolments, isTheirEnrolment)
    .leftJoin(attempts, and(isTheirs, eq(attempts.itemId, courseItems.id)))
    .leftJoin(scormPackages, currentPackage)
    .leftJoin(scormAttempts, ownRun)
    .where(and(eq(courseModules.courseId, courseId), eq(courseModules.hidden, false)))
    .orderBy(asc(courseModules.position), asc(courseItems.position));
}

/** Its package gives it an order, or it waits for something its author asked for. */
const hasRule = ({ order, waits }: Pick<OrderedLesson, 'order' | 'waits'>) =>
  (order?.rule ?? waits) ? { hasPrerequisites: true } : {};

/**
 * A course's modules, with how far an enrolment is in each item. Without one nothing is started.
 * `rulesOnly` leaves out the order of the course: a lesson then waits for its package's rule alone.
 */
export async function modulesOf(
  db: Database,
  of: { courseId: string; enrolmentId: string | null; rulesOnly?: boolean },
): Promise<MyModule[]> {
  const rows = await rowsOf(db, of);
  const modules = new Map<string, MyModule>();
  const lessons: OrderedLesson[] = [];
  for (const { module: row, item, attempt, addon, opensAt, ...rule } of rows) {
    const module = modules.get(row.id) ?? toMyModule(row);
    modules.set(row.id, module);
    if (item) {
      const lesson = toMyItem(item, attempt, { addon, marked: rule.marked });
      module.items.push({
        ...lesson,
        ...(rule.others && { optional: true }),
        ...hasRule(rule),
        ...(of.enrolmentId === null && opensAt && { opensAt }),
      });
      lessons.push({ ...lesson, ...rule, optional: item.optional, opensAt });
    }
  }
  const waiting = of.rulesOnly ? rulesOf(lessons, true) : waitingIn(lessons, !!rows[0]?.isInOrder);
  return inOrder([...modules.values()], waiting);
}

// A course that was never divided is one module with one item, and both have the course's id.
export function asOneItem({
  course,
  state,
  attempt,
}: Pick<MyCourse, 'course' | 'state' | 'attempt'>): MyModule[] {
  const { id, title, description, kind, durationSeconds, linkHost, completion } = course;
  const { video, addon } = course;
  if (kind === null || completion === null) {
    return [];
  }
  const item = { id, title, description, kind, durationSeconds, linkHost, completion };
  const own = { ...(addon && { addon }), ...(video && { video }) };
  return [{ id, title: null, items: [{ ...item, ...own, state, attempt }] }];
}

/** What one of the person's courses is made of, and how far they are in each item. Only reads. */
export async function findMyOutline(
  db: Database,
  request: LaunchRequest,
): Promise<MyOutlineResult> {
  const result = await findMyCourse(db, request);
  if (result.status !== 'found') {
    return result;
  }
  const { course } = result;
  const { enrolmentId } = course;
  const modules = course.itemCounts
    ? await modulesOf(db, { courseId: course.course.id, enrolmentId })
    : asOneItem(course);
  // Counted from the items shown, so the two agree when the course changes between the reads.
  const items = modules.flatMap((module) => module.items).filter((item) => !item.optional);
  const completed = items.filter(({ state }) => state === 'completed').length;
  const itemCounts = { total: items.length, completed };
  return { status: 'found', outline: { course, itemCounts, modules } };
}
