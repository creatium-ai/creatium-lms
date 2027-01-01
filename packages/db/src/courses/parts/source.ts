import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courses } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { itemsIn, modulesIn } from '../copy/contents.js';
import { type ItemToCopy } from '../copy/modules.js';
import { NO_OPENING, type Opening, openingOf } from '../items/opening.js';
import { readModules } from '../modules/read.js';
import { type CourseItemKindName } from '../modules/values.js';
import { notDeleted } from '../not-deleted.js';

/** A module that parts are taken from, with its lessons in order. */
export interface SourceModule extends Opening {
  id: string;
  title: string;
  hidden: boolean;
  /** Shown after its last lesson. It comes along with the whole module. */
  textBelow: string | null;
  items: ItemToCopy[];
}

/**
 * The course that parts are taken from. Held to the end: a delete or another change waits, so its
 * files and lessons are all there.
 */
export async function holdSource(
  tx: Transaction,
  organisationId: string,
  courseId: string,
): Promise<CourseRow | undefined> {
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
    .for('share');
  return course;
}

/** A course that was never divided: one module with one lesson, both under the course's own id. */
async function asOneModule(tx: Transaction, course: CourseRow): Promise<SourceModule[]> {
  const { id, organisationId, title } = course;
  const { modules } = await readModules(tx, course);
  return modules.map(({ items }) => ({
    id,
    title,
    hidden: false,
    textBelow: null,
    ...NO_OPENING,
    items: items.map(({ started: _started, answered: _answered, kind, ...item }) => ({
      ...item,
      // One of a kind that no item can be is refused as a lesson that cannot be opened.
      kind: kind as CourseItemKindName,
      ltiParams: item.ltiParams ?? null,
      collection: item.collection ?? null,
      groupMode: null,
      groupSetId: null,
      questionSet: item.questionSet ?? null,
      moreFileIds: item.moreFileIds ?? [],
      textAbove: item.textAbove ?? null,
      instructions: item.instructions ?? null,
      handInWays: item.handInWays ?? null,
      peerReview: item.peerReview ?? null,
      poll: item.poll ?? null,
      optional: false,
      hidden: false,
      ...NO_OPENING,
      position: 0,
      organisationId,
      courseId: id,
      moduleId: id,
      libraryItemId: null,
      // As the database has it for a new lesson.
      gradeWeight: 1,
      gradeCategoryId: null,
      removedAt: null,
    })),
  }));
}

/** What a course has to take, without what was taken out of it. */
export async function partsOf(tx: Transaction, course: CourseRow): Promise<SourceModule[]> {
  if (!course.hasModules) {
    return asOneModule(tx, course);
  }
  const modules = await modulesIn(tx, course.id);
  const items = await itemsIn(tx, course.id, true);
  return modules.map(({ id, title, hidden, textBelow, ...module }) => ({
    id,
    title,
    hidden,
    textBelow,
    ...openingOf(module),
    items: items
      .filter(({ moduleId }) => moduleId === id)
      .map(({ createdAt: _createdAt, updatedAt: _updatedAt, ...item }) => item),
  }));
}
