import { and, asc, eq, exists, inArray, isNull, or, sql } from 'drizzle-orm';
import { courseSkillIds } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseKindName, type CourseRow } from '../authoring.js';
import { linkColumns } from '../content-values.js';
import { lessonFilesById } from '../../lesson-files/read.js';
import { type LessonFileRow } from '../../lesson-files/upload.js';
import { videoFiles } from '../../videos/files.js';
import { type VideoRow } from '../../videos/uploads.js';
import { notDeleted } from '../not-deleted.js';
import { isAt } from '../played.js';
import { isCourseStarted } from '../started.js';
import { canBeFirstItem, type StoredItem } from './values.js';

const { attempts, courseItems, courseModules, courses, handIns, peerReviews, pollAnswers } = schema;

export interface ReadItem extends StoredItem {
  /** Someone has opened it. */
  started: boolean;
  /** People answered this poll, or got work of others to review for this assignment. Left out for the one item of a course that was never divided. */
  answered?: boolean;
}

/** An item as it is read: the only one of a course that was never divided can be of any kind. */
export type ShownItem = Omit<ReadItem, 'kind'> & {
  kind: CourseKindName;
};

export interface ReadModule {
  id: string;
  /** Null for the one part of a course that was never divided. */
  title: string | null;
  hidden?: boolean;
  items: ShownItem[];
}

/** The uploaded files that the items name, by id. */
export interface ItemFiles {
  videos: ReadonlyMap<string, VideoRow>;
  lessonFiles: ReadonlyMap<string, LessonFileRow>;
}

export interface ReadModules {
  courseId: string;
  revision: number;
  modules: ReadModule[];
  canChange: boolean;
  files: ItemFiles;
}

const isAnswered = (tx: Transaction) =>
  sql`${or(
    exists(
      tx
        .select({ id: attempts.id })
        .from(pollAnswers)
        .innerJoin(attempts, eq(attempts.id, pollAnswers.attemptId))
        .where(isAt(courseItems.id)),
    ),
    exists(
      tx
        .select({ id: attempts.id })
        .from(peerReviews)
        .innerJoin(handIns, eq(handIns.id, peerReviews.handInId))
        .innerJoin(attempts, eq(attempts.id, handIns.attemptId))
        .where(isAt(courseItems.id)),
    ),
  )}`.mapWith(Boolean);

/** The items of a course with the module each is in, without the removed ones. */
const itemsOf = (tx: Transaction, courseId: string) =>
  tx
    .select({
      moduleId: courseItems.moduleId,
      item: {
        id: courseItems.id,
        position: courseItems.position,
        optional: courseItems.optional,
        hidden: courseItems.hidden,
        skillIds: courseSkillIds,
        kind: courseItems.kind,
        title: courseItems.title,
        description: courseItems.description,
        contentUrl: courseItems.contentUrl,
        completionRule: courseItems.completionRule,
        completionPercent: courseItems.completionPercent,
        durationSeconds: courseItems.durationSeconds,
        launchTargetId: courseItems.launchTargetId,
        ltiToolId: courseItems.ltiToolId,
        ltiParams: courseItems.ltiParams,
        activity: courseItems.activity,
        openIn: courseItems.openIn,
        mayRecord: courseItems.mayRecord,
        pageId: courseItems.pageId,
        fileId: courseItems.fileId,
        videoId: courseItems.videoId,
        instructions: courseItems.instructions,
        handInWays: courseItems.handInWays,
        peerReview: courseItems.peerReview,
        poll: courseItems.poll,
        answered: isAnswered(tx),
        started: exists(
          tx.select({ id: attempts.id }).from(attempts).where(isAt(courseItems.id)),
        ).mapWith(Boolean),
      },
    })
    .from(courseItems)
    .where(and(eq(courseItems.courseId, courseId), isNull(courseItems.removedAt)))
    // Two at one place, as an API from before a kind of lesson can leave them, keep one order.
    .orderBy(asc(courseItems.position), asc(courseItems.id));

async function dividedInto(tx: Transaction, courseId: string): Promise<ReadModule[]> {
  const modules = await tx
    .select({ id: courseModules.id, title: courseModules.title, hidden: courseModules.hidden })
    .from(courseModules)
    .where(eq(courseModules.courseId, courseId))
    .orderBy(asc(courseModules.position));
  const items = await itemsOf(tx, courseId);
  return modules.map((module) => ({
    ...module,
    items: items.filter(({ moduleId }) => moduleId === module.id).map(({ item }) => item),
  }));
}

const ONLY_AN_ITEM_HAS = {
  pageId: null,
  fileId: null,
  instructions: null,
  handInWays: null,
  peerReview: null,
  poll: null,
};

/** A course that was never divided, as one module with one item. Both have the course's id. */
function asOneModule(course: CourseRow, started: boolean): ReadModule[] {
  const { id, title, kind, completionRule } = course;
  if (kind === null || completionRule === null) {
    return [];
  }
  const { contentUrl, completionPercent, durationSeconds, launchTargetId } = course;
  const { ltiToolId, videoId } = course;
  // What only a whole course has yet.
  const own = { ltiToolId, videoId, ...(course.ltiParams && { ltiParams: course.ltiParams }) };
  const content = { ...own, kind, contentUrl, completionRule, completionPercent, durationSeconds };
  const shown = { ...content, launchTargetId, ...linkColumns({}), ...ONLY_AN_ITEM_HAS };
  const item = { id, title, description: null, optional: false, hidden: false, ...shown, started };
  return [{ id, title: null, items: [item] }];
}

/** Read with the items: a file could be gone a moment later, when nothing names it any more. */
async function filesOf(
  tx: Transaction,
  { organisationId }: CourseRow,
  modules: readonly ReadModule[],
): Promise<ItemFiles> {
  const items = modules.flatMap((module) => module.items);
  const videoIds = items.flatMap(({ videoId }) => videoId ?? []);
  const fileIds = items.flatMap(({ fileId }) => fileId ?? []);
  return {
    videos: await videoFiles(tx, organisationId, videoIds),
    lessonFiles: await lessonFilesById(tx, organisationId, fileIds),
  };
}

/** The modules of a course, for a transaction in which its row and theirs stay as they are. */
export async function readModules(tx: Transaction, course: CourseRow): Promise<ReadModules> {
  const { id: courseId, modulesRevision: revision } = course;
  if (course.hasModules) {
    const modules = await dividedInto(tx, courseId);
    const files = await filesOf(tx, course, modules);
    return { courseId, revision, modules, canChange: true, files };
  }
  const started = await isCourseStarted(tx, courseId);
  const modules = asOneModule(course, started);
  const canDivide = modules.every(({ items }) => items.every(canBeFirstItem));
  const files = await filesOf(tx, course, modules);
  return { courseId, revision, modules, canChange: canDivide && !started, files };
}

export const findCourseModules = (
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<ReadModules | undefined> =>
  db.transaction(
    async (tx) => {
      const [course] = await tx
        .select()
        .from(courses)
        .where(
          and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted),
        );
      return course && readModules(tx, course);
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );

export interface ModuleTotals {
  modules: number;
  items: number;
  optional?: number;
}

/** How many modules and items each of these courses has. A course without modules has no entry. */
export async function moduleTotals(
  db: Database,
  rows: readonly Pick<CourseRow, 'id' | 'hasModules'>[],
): Promise<Map<string, ModuleTotals>> {
  const ids = rows.filter((course) => course.hasModules).map((course) => course.id);
  if (ids.length === 0) {
    return new Map();
  }
  const modules = db.$count(courseModules, eq(courseModules.courseId, courses.id));
  const ofCourse = and(eq(courseItems.courseId, courses.id), isNull(courseItems.removedAt));
  const items = db.$count(courseItems, and(ofCourse, eq(courseItems.optional, false)));
  const optional = db.$count(courseItems, and(ofCourse, eq(courseItems.optional, true)));
  const found = await db
    .select({ id: courses.id, modules, items, optional })
    .from(courses)
    .where(inArray(courses.id, ids));
  return new Map(
    found.map(({ id, optional, ...totals }) => [id, optional ? { ...totals, optional } : totals]),
  );
}
