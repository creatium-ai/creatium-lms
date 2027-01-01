import { inArray } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { holdLiveLtiTool } from '../../lti/tools.js';
import { holdCompanyStorage } from '../../company-storage.js';
import { courseItems, courseModules, courses, videos } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdCategories, requireRoom } from '../category-limit.js';
import { contentColumns, type CourseRow } from '../content-values.js';
import { madeBefore } from '../made-once.js';
import { itemColumns } from '../modules/values.js';
import { addDates } from '../sessions/copy.js';
import { type CourseFromFile, type CourseFromFileResult } from './new-course.js';
import { addLessonFiles } from './lesson-files.js';
import { keepFiles } from './new-files.js';
import { addQuestions } from './questions.js';
import { addPackages, addPages, addPictures, addVideos } from './write-files.js';

/** Nothing is written: they say so to the caller of the transaction. */
class FilesGone extends Error {}
class MadeBefore extends Error {}

async function addCourse(
  tx: Transaction,
  organisationId: string,
  made: CourseFromFile,
): Promise<CourseRow> {
  const { id, title, description, objectives, category, thumbnailUrl, coverPhoto } = made;
  const { content, cover, modules, inOrder, outlineLayout } = made;
  const [course] = await tx
    .insert(courses)
    .values({
      ...{ id, organisationId, title, description, objectives, category, thumbnailUrl, coverPhoto },
      ...(content && { ...contentColumns(content), videoId: content.videoId ?? null }),
      hasModules: modules !== null,
      inOrder,
      outlineLayout,
      coverVersion: cover?.id ?? null,
    })
    // Another try with this id that is still running is waited for here. The id is in two unique
    // keys, and either can be the one that says no.
    .onConflictDoNothing()
    .returning();
  if (!course) {
    throw new MadeBefore();
  }
  if (made.videos.length > 0) {
    const ids = made.videos.map((video) => video.id);
    await tx.update(videos).set({ courseId: id }).where(inArray(videos.id, ids));
  }
  return course;
}

async function addModules(
  tx: Transaction,
  { id: courseId, organisationId }: CourseRow,
  modules: NonNullable<CourseFromFile['modules']>,
): Promise<void> {
  const placed = modules.map(({ items, ...module }, position) => ({
    // A file names its modules, and what waits for one of them names it so too.
    row: { ...module, id: module.id ?? crypto.randomUUID(), organisationId, courseId, position },
    items,
  }));
  if (placed.length > 0) {
    await tx.insert(courseModules).values(placed.map(({ row }) => row));
  }
  const items = placed.flatMap(({ row: { id: moduleId }, items }) =>
    items.map(({ content, dates: _dates, ...item }, position) => ({
      ...item,
      ...itemColumns(content),
      ...{ organisationId, courseId, moduleId, position },
    })),
  );
  if (items.length > 0) {
    await tx.insert(courseItems).values(items);
  }
  const dates = modules.flatMap(({ items: all }) =>
    all.flatMap((item) => (item.dates ?? []).map((date) => ({ ...date, itemId: item.id }))),
  );
  await addDates(tx, organisationId, dates);
}

const countsOf = ({ modules, content }: CourseFromFile) => ({
  modules: String(modules?.length ?? 0),
  lessons: String(
    modules ? modules.reduce((sum, { items }) => sum + items.length, 0) : Number(content !== null),
  ),
});

async function holdTools(tx: Transaction, organisationId: string, made: CourseFromFile) {
  const lessons = made.modules?.flatMap((module) => module.items.map((item) => item.content)) ?? [];
  const ids = new Set([made.content, ...lessons].map((item) => item?.ltiToolId));
  for (const id of ids) {
    if (id && !(await holdLiveLtiTool(tx, organisationId, id))) {
      throw new FilesGone();
    }
  }
}

async function write(tx: Transaction, actor: AuditActor, file: CourseFromFile): Promise<CourseRow> {
  const { organisationId } = actor;
  // The order of the locks: the categories, the company, then rows.
  const [category = null] = await holdCategories(tx, organisationId, [file.category]);
  const made = { ...file, category };
  await holdCompanyStorage(tx, organisationId, made.bytes);
  if (await madeBefore(tx, organisationId, made.id)) {
    throw new MadeBefore();
  }
  await requireRoom(tx, organisationId, [category]);
  await holdTools(tx, organisationId, made);
  const places = [
    ...new Set(made.packages.map(({ storagePrefix }) => storagePrefix)),
    ...[...made.videos, ...made.lessonFiles].map(({ storageKey }) => storageKey),
  ];
  if (!(await keepFiles(tx, organisationId, places))) {
    throw new FilesGone();
  }
  await addVideos(tx, actor, made.videos);
  await addLessonFiles(tx, actor, made.lessonFiles);
  await addQuestions(tx, actor, made.questions);
  const course = await addCourse(tx, organisationId, made);
  await addPictures(tx, course, made);
  await addPages(tx, organisationId, made.pages);
  await addModules(tx, course, made.modules ?? []);
  await addPackages(tx, actor, course, made.packages);
  const details = countsOf(made);
  await recordAudit(tx, actor, { action: 'course.created', targetId: course.id, details });
  return course;
}

/** Makes a draft with everything in it, or nothing at all. Nobody is enrolled. */
export async function addCourseFromFile(
  db: Database,
  actor: AuditActor,
  made: CourseFromFile,
): Promise<CourseFromFileResult> {
  try {
    const course = await db.transaction((tx) => write(tx, actor, made));
    return { status: 'made', course };
  } catch (err) {
    if (err instanceof FilesGone) {
      return { status: 'files_gone' };
    }
    if (!(err instanceof MadeBefore)) {
      throw err;
    }
    const before = await madeBefore(db, actor.organisationId, made.id);
    return typeof before === 'object'
      ? { status: 'made_before', course: before }
      : { status: 'deleted' };
  }
}
