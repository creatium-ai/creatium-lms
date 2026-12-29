import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type AttemptState } from '../attempt-state.js';
import { type CourseKindName } from '../authoring.js';
import { type LinkActivityName, type LinkOpeningName } from '../content-values.js';
import { type LaunchRequest } from '../launch.js';
import {
  attemptStateOf,
  completionOf,
  findMyCourse,
  linkHostOf,
  type ItemCounts,
  type LearnerCompletion,
  type MyCourse,
  type MyCourseResult,
} from '../my-course.js';
import { videoBeforeOf, type VideoBefore } from '../video-before.js';
import { type LearnerState, type LessonBefore, opensAfterIn, stateOf } from './in-order.js';

const { attempts, courseItems, courseModules, courses } = schema;

/** An item as its learner sees it before opening it. The address comes only with a launch. */
export interface MyItem {
  id: string;
  title: string;
  description: string | null;
  kind: CourseKindName;
  durationSeconds: number | null;
  linkHost: string | null;
  /** What a link is, and where it opens. Left out for a plain web page in a new tab. */
  activity?: LinkActivityName;
  openIn?: LinkOpeningName;
  completion: LearnerCompletion;
  /** There are words around its package. */
  hasPage?: boolean;
  video?: VideoBefore;
  state: LearnerState;
  /** Left out when it can be opened. Else the lesson before it that is to be completed first. */
  opensAfter?: LessonBefore;
  attempt: AttemptState | null;
}

export interface MyModule {
  id: string;
  title: string | null;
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

const toMyItem = (item: ItemRow, attempt: AttemptRecord | null): MyItem => ({
  id: item.id,
  title: item.title,
  description: item.description,
  kind: item.kind,
  durationSeconds: item.durationSeconds,
  linkHost: linkHostOf(item),
  ...(item.activity === null ? {} : { activity: item.activity }),
  ...(item.openIn === 'tab' ? {} : { openIn: item.openIn }),
  completion: completionOf(item),
  ...(item.kind === 'scorm' && item.pageId !== null ? { hasPage: true } : {}),
  ...videoBeforeOf(item, attempt),
  state: stateOf(attempt),
  attempt: attemptStateOf(attempt),
});

/** The modules with, on each lesson that has to wait, what it opens after. */
function inOrder(modules: readonly MyModule[]): MyModule[] {
  const waiting = opensAfterIn(modules.flatMap(({ items }) => items));
  const withBefore = (item: MyItem): MyItem => {
    const opensAfter = waiting.get(item.id);
    return opensAfter ? { ...item, opensAfter } : item;
  };
  return modules.map((module) => ({ ...module, items: module.items.map(withBefore) }));
}

/** A course's modules, with how far an enrolment is in each item. Without one nothing is started. */
export async function modulesOf(
  db: Database,
  { courseId, enrolmentId }: { courseId: string; enrolmentId: string | null },
): Promise<MyModule[]> {
  const isTheirs = enrolmentId === null ? sql`false` : eq(attempts.enrolmentId, enrolmentId);
  const rows = await db
    .select({
      moduleId: courseModules.id,
      moduleTitle: courseModules.title,
      isInOrder: courses.inOrder,
      item: courseItems,
      attempt: attempts,
    })
    .from(courseModules)
    .innerJoin(courses, eq(courses.id, courseModules.courseId))
    .leftJoin(
      courseItems,
      and(
        eq(courseItems.moduleId, courseModules.id),
        eq(courseItems.courseId, courseModules.courseId),
        isNull(courseItems.removedAt),
      ),
    )
    .leftJoin(attempts, and(isTheirs, eq(attempts.itemId, courseItems.id)))
    .where(eq(courseModules.courseId, courseId))
    .orderBy(asc(courseModules.position), asc(courseItems.position));
  const modules = new Map<string, MyModule>();
  for (const { moduleId, moduleTitle, item, attempt } of rows) {
    const module = modules.get(moduleId) ?? { id: moduleId, title: moduleTitle, items: [] };
    modules.set(moduleId, module);
    if (item) {
      module.items.push(toMyItem(item, attempt));
    }
  }
  return rows[0]?.isInOrder ? inOrder([...modules.values()]) : [...modules.values()];
}

// A course that was never divided is one module with one item, and both have the course's id.
export function asOneItem({
  course,
  state,
  attempt,
}: Pick<MyCourse, 'course' | 'state' | 'attempt'>): MyModule[] {
  const { id, title, description, kind, durationSeconds, linkHost, completion, video } = course;
  if (kind === null || completion === null) {
    return [];
  }
  const item = { id, title, description, kind, durationSeconds, linkHost, completion };
  return [{ id, title: null, items: [{ ...item, ...(video && { video }), state, attempt }] }];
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
  const items = modules.flatMap((module) => module.items);
  const completed = items.filter(({ state }) => state === 'completed').length;
  const itemCounts = { total: items.length, completed };
  return { status: 'found', outline: { course, itemCounts, modules } };
}
