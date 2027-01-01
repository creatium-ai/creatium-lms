import { and, asc, eq, exists, inArray, isNull } from 'drizzle-orm';
import { courseSkillIds } from '../../assessment-skills.js';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseKindName, type CourseRow } from '../authoring.js';
import { linkColumns } from '../content-values.js';
import { filesOfItem } from '../../lesson-files/of-item.js';
import { lessonFilesById } from '../../lesson-files/read.js';
import { type LessonFileRow } from '../../lesson-files/upload.js';
import { videoFiles } from '../../videos/files.js';
import { type VideoRow } from '../../videos/uploads.js';
import { NO_OPENING, type Opening } from '../items/opening.js';
import { notDeleted } from '../not-deleted.js';
import { isAt } from '../played.js';
import { isCourseStarted } from '../started.js';
import { canBeFirstItem, type StoredItem } from './values.js';

const { attempts, courseItems, courseModules, courses } = schema;

export interface ReadItem extends StoredItem {
  /** Someone has opened it. */
  started: boolean;
}

/** An item as it is read: the only one of a course that was never divided can be of any kind. */
export type ShownItem = Omit<ReadItem, 'kind'> & {
  kind: CourseKindName;
};

export interface ReadModule extends Partial<Opening> {
  id: string;
  /** Null for the one part of a course that was never divided. */
  title: string | null;
  hidden?: boolean;
  textBelow?: string | null;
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

/** What an item can have that a course without modules mostly has not. */
const ITS_OWN = {
  pageId: courseItems.pageId,
  fileId: courseItems.fileId,
  moreFileIds: courseItems.moreFileIds,
  videoId: courseItems.videoId,
  questionSet: courseItems.questionSet,
  collection: courseItems.collection,
  groupMode: courseItems.groupMode,
  groupSetId: courseItems.groupSetId,
};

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
        opensAt: courseItems.opensAt,
        opensAfterDays: courseItems.opensAfterDays,
        opensWhen: courseItems.opensWhen,
        opensFor: courseItems.opensFor,
        skillIds: courseSkillIds,
        kind: courseItems.kind,
        title: courseItems.title,
        description: courseItems.description,
        textAbove: courseItems.textAbove,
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
        ...ITS_OWN,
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
    .select({
      id: courseModules.id,
      title: courseModules.title,
      hidden: courseModules.hidden,
      opensAt: courseModules.opensAt,
      opensAfterDays: courseModules.opensAfterDays,
      opensWhen: courseModules.opensWhen,
      opensFor: courseModules.opensFor,
      textBelow: courseModules.textBelow,
    })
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
  ...{ pageId: null, fileId: null, questionSet: null, collection: null },
  ...{ groupMode: null, groupSetId: null },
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
  const marks = { optional: false, hidden: false, ...NO_OPENING };
  const item = { id, title, description: null, textAbove: null, ...marks, ...shown, started };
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
  const fileIds = items.flatMap(filesOfItem);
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
