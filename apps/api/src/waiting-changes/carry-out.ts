import {
  detailsRevision,
  holdForItems,
  keepOutlineFitting,
  type Transaction,
  updateCourse,
} from '@open-lms/db';
import { type By, type ChangeKind, type ChangeOf } from '../draft-courses/by.js';
import { modulesOf, readCourseNow } from '../draft-courses/course-now.js';
import { saveDraft } from '../draft-courses/draft.js';
import { addLinkLesson, addModule, changeLesson, changeModule } from '../draft-courses/modules.js';
import { addPageLesson, keepPage, rewritten } from '../draft-courses/pages.js';
import { actorOf } from '../people/answer.js';
import { changesOf } from '../routes/course-content.js';
import { changed } from '../routes/courses.js';
import { noLongerFits } from './refusals.js';
import { detailsOf } from './show/details.js';

/** Whoever applies the change, with the transaction that also closes it. */
export type Applying = By & { db: Transaction; mayChangePublished: true };

type CarryOut = {
  [Kind in ChangeKind]: (by: Applying, change: ChangeOf<Kind>) => Promise<unknown>;
};

/** Saves as the settings of a course do, with what they were as what the person saw. */
async function changeDetails(
  by: Applying,
  { params: { courseId }, body: { detailsRevision: read, ...changes } }: ChangeOf<'details'>,
): Promise<void> {
  const { course } = await readCourseNow(by, courseId);
  if (detailsRevision(course) !== read) {
    throw noLongerFits();
  }
  const actor = actorOf(by.principal, by.requestId);
  changed(await updateCourse(by.db, actor, courseId, changesOf(changes), detailsOf(course)));
}

/**
 * The page learners have open is never written over. As in the editor, the lesson gets a new one.
 * The outline is as it was, so a change of it that waits still fits.
 */
async function replacePage(by: Applying, change: ChangeOf<'page'>): Promise<void> {
  const { courseId } = change.params;
  // An editor can change the page without changing the outline revision.
  if (!(await holdForItems(by.db, by.principal.organisationId, courseId))) {
    throw noLongerFits();
  }
  const now = await readCourseNow(by, courseId);
  const { page, doc } = await rewritten(by, now, change);
  const { pageId } = await keepPage(by, doc);
  const held = new Set(
    now.outline.modules.flatMap(({ items }) =>
      items.filter((item) => item.pageId === page.id).map(({ id }) => id),
    ),
  );
  const content = { kind: 'page', pageId } as const;
  const modules = modulesOf(now).map((module) => ({
    ...module,
    items: module.items.map((item) =>
      item.id !== undefined && held.has(item.id) ? { ...item, content } : item,
    ),
  }));
  const from = { courseId: now.course.id, revision: now.outline.revision };
  const { revision } = await saveDraft(by, from, modules);
  await keepOutlineFitting(by.db, from.courseId, from.revision, revision);
}

const CARRY_OUT: CarryOut = {
  details: changeDetails,
  new_module: addModule,
  module: changeModule,
  new_page_lesson: addPageLesson,
  new_link_lesson: addLinkLesson,
  lesson: changeLesson,
  page: replacePage,
};

/** Makes the change, by the rules of a person's own save. Throws why when it is refused. */
export async function carryOut<Kind extends ChangeKind>(
  by: Applying,
  change: ChangeOf<Kind> & { kind: Kind },
): Promise<void> {
  await CARRY_OUT[change.kind](by, change);
}
