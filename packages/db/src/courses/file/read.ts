import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import {
  cmi5PackageFiles,
  coursePictures,
  courses,
  lessonPages,
  lessonPictures,
  scormPackageFiles,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type Cmi5PackageRow } from '../cmi5/packages.js';
import { type CourseRow } from '../content-values.js';
import {
  isPackageKind,
  itemsIn,
  modulesIn,
  type PackageKind,
  packageNow,
} from '../copy/contents.js';
import { type CourseItemRow, type CourseModuleRow } from '../modules/values.js';
import { notDeleted } from '../not-deleted.js';
import { type ScormPackageRow } from '../scorm/packages.js';
import { comingDatesOf } from '../sessions/copy.js';
import { type SessionDateValues } from '../sessions/rows.js';
import { type FileOfLesson, lessonFilesOf } from './lesson-files.js';
import { type QuestionInFile, questionsIn } from './questions.js';
import { type FileOfVideo, videosOf } from './videos.js';

/** The stored files of one upload. Several lessons can play from it. */
export interface StoredFiles {
  kind: PackageKind;
  storagePrefix: string;
  files: { path: string; size: number }[];
}

/** What one lesson, or the course itself, plays of an upload. */
export interface PlayedPackage {
  /** Null for a course without modules. */
  itemId: string | null;
  storagePrefix: string;
  title: string;
  /** What the manifest says of this lesson of a SCORM package. A cmi5 package has only one. */
  launchHref: string | null;
  settings: Record<string, unknown> | null;
  manifestId?: string;
}

/** All an author put in a course, less the words, pictures and files, which are read one by one. */
export interface CourseContents {
  course: CourseRow;
  modules: CourseModuleRow[];
  items: CourseItemRow[];
  played: PlayedPackage[];
  uploads: StoredFiles[];
  /** Each uploaded video once, in the order of the lessons. Several can play it. */
  videos: FileOfVideo[];
  /** Each PDF, Word file and slide deck once, in the order of the lessons. */
  lessonFiles: FileOfLesson[];
  /** The dates to come of its classroom sessions. */
  sessionDates: (SessionDateValues & { itemId: string })[];
  /** Each question that a lesson has chosen, once. */
  questions: QuestionInFile[];
  /** What the pages and pictures take, never less: a page has at least this many bytes as text. */
  written: { pages: number; pictures: number; bytes: number };
}

/** Each can refuse the course by throwing. Then nothing is recorded. */
export interface CourseLimits {
  /** The package of each lesson as it is stored, before its files and the next one are read. */
  take: (row: ScormPackageRow | Cmi5PackageRow) => void;
  check: (contents: CourseContents) => void;
  /** The LMS reads it for its own copy. Nobody takes it, so there is nothing to record. */
  unrecorded?: boolean;
}

const FILES = { scorm: scormPackageFiles, cmi5: cmi5PackageFiles } as const;

async function filesOf(tx: Transaction, kind: PackageKind, packageId: string) {
  const files = FILES[kind] as typeof scormPackageFiles;
  return tx
    .select({ path: files.path, size: files.size })
    .from(files)
    .where(eq(files.packageId, packageId))
    .orderBy(asc(files.pathKey));
}

async function packagesIn(
  tx: Transaction,
  course: CourseRow,
  items: readonly CourseItemRow[],
  take: CourseLimits['take'],
) {
  const places = [
    { kind: course.kind, itemId: null },
    ...items.map(({ id, kind }) => ({ kind, itemId: id })),
  ];
  const played: PlayedPackage[] = [];
  const uploads = new Map<string, StoredFiles>();
  for (const { kind, itemId } of places) {
    const row = isPackageKind(kind) ? await packageNow(tx, kind, course.id, itemId) : undefined;
    if (!row || !isPackageKind(kind)) {
      continue;
    }
    take(row);
    const { id, storagePrefix, title } = row;
    const { launchHref, settings } = kind === 'scorm' ? row : { launchHref: null, settings: null };
    played.push({
      itemId,
      storagePrefix,
      title,
      launchHref,
      settings,
      ...(row.lessonOrder && { manifestId: row.lessonOrder.identifier }),
    });
    if (!uploads.has(storagePrefix)) {
      uploads.set(storagePrefix, { kind, storagePrefix, files: await filesOf(tx, kind, id) });
    }
  }
  return { played, uploads: [...uploads.values()] };
}

const bytesOf = sql<number>`coalesce(sum(octet_length(bytes)), 0)`.mapWith(Number);

async function writtenIn(tx: Transaction, course: CourseRow, items: readonly CourseItemRow[]) {
  const pageIds = items.flatMap(({ pageId }) => pageId ?? []);
  const [cover] = await tx
    .select({ bytes: bytesOf })
    .from(coursePictures)
    .where(eq(coursePictures.courseId, course.id));
  if (pageIds.length === 0) {
    return { pages: 0, pictures: course.coverVersion === null ? 0 : 1, bytes: cover.bytes };
  }
  const { doc, id, pictureIds } = lessonPages;
  const pages = await tx
    .select({ pictureIds, bytes: sql<number>`octet_length(${doc}::text)`.mapWith(Number) })
    .from(lessonPages)
    .where(inArray(id, pageIds));
  const inPages = [...new Set(pages.flatMap((page) => page.pictureIds))];
  const [shown] = await tx
    .select({ bytes: bytesOf })
    .from(lessonPictures)
    .where(inArray(lessonPictures.id, inPages));
  return {
    pages: pages.length,
    pictures: inPages.length + (course.coverVersion === null ? 0 : 1),
    bytes: pages.reduce((sum, page) => sum + page.bytes, cover.bytes + shown.bytes),
  };
}

const countsOf = ({ course, modules, items }: CourseContents) => ({
  modules: String(modules.length),
  lessons: String(course.hasModules ? items.length : Number(course.kind !== null)),
});

/** All of a course that the caller holds. */
async function contentsOf(
  tx: Transaction,
  course: CourseRow,
  take: CourseLimits['take'],
): Promise<CourseContents> {
  const modules = await modulesIn(tx, course.id);
  const placed = await itemsIn(tx, course.id);
  // The files are numbered in this order, so the same course always makes the same file.
  const items = modules.flatMap(({ id }) => placed.filter(({ moduleId }) => moduleId === id));
  return {
    course,
    modules,
    items,
    ...(await packagesIn(tx, course, items, take)),
    videos: await videosOf(tx, [course, ...items]),
    lessonFiles: await lessonFilesOf(tx, course.organisationId, items),
    sessionDates: await comingDatesOf(
      tx,
      items.filter(({ kind }) => kind === 'session').map(({ id }) => id),
    ),
    questions: await questionsIn(tx, course.organisationId, items),
    written: await writtenIn(tx, course, items),
  };
}

/**
 * Reads what goes in the file of a course, as it is at one moment, and records that someone took
 * it, unless nobody did. Undefined when the company has no such course, or has deleted it.
 */
export const readCourseContents = (
  db: Database,
  actor: AuditActor,
  courseId: string,
  { take, check, unrecorded }: CourseLimits,
): Promise<CourseContents | undefined> =>
  db.transaction(async (tx) => {
    const isIt = and(eq(courses.id, courseId), eq(courses.organisationId, actor.organisationId));
    // Held to the end: a save of its modules waits, so its lessons and their files fit together.
    const [course] = await tx.select().from(courses).where(and(isIt, notDeleted)).for('share');
    if (!course) {
      return undefined;
    }
    const contents = await contentsOf(tx, course, take);
    check(contents);
    if (!unrecorded) {
      await recordAudit(tx, actor, {
        action: 'course.exported',
        targetId: courseId,
        details: countsOf(contents),
      });
    }
    return contents;
  });
