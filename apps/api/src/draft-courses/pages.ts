import { type PageDoc, pagePictures } from '@open-lms/contracts';
import { addPage, findPage, savePage, type SavePageResult } from '@open-lms/db';
import { pageFromMarkdown } from '../lesson-pages/from-markdown/page.js';
import { type By, type ChangeOf } from './by.js';
import { type CourseNow, readCourseNow } from './course-now.js';
import { addLesson } from './modules.js';
import { docOf, docWithPart } from './page-text.js';
import { doesNotFit, REFUSALS } from './refusals.js';

const REFUSED = {
  not_found: REFUSALS.noPage,
  no_such_picture: () => doesNotFit(['A picture in it is not there']),
  changed: REFUSALS.pageChanged,
  live: REFUSALS.published,
};

const written = (doc: PageDoc) => ({ doc, pictureIds: pagePictures(doc) });

function saved(result: SavePageResult) {
  if (result.status !== 'saved') {
    throw REFUSED[result.status]();
  }
  return { pageId: result.page.id, pageRevision: result.page.revision };
}

/**
 * A lesson with a page of its own. The page is kept first, as the editor does: should the save of
 * the course then be refused, no lesson names the page and it is swept away later.
 */
export function addPageLesson(by: By, { params, body }: ChangeOf<'new_page_lesson'>) {
  const { title, description, markdown, ...to } = body;
  const doc = docOf(markdown, pageFromMarkdown);
  return addLesson(by, { ...params, ...to }, async () => {
    const page = await keepPage(by, doc);
    const content = { kind: 'page', pageId: page.pageId } as const;
    return { item: { title, description, content }, made: page };
  });
}

/** The page as it is kept, only when a lesson of this course holds it. */
async function pageIn(
  { db, principal: { organisationId } }: Pick<By, 'db' | 'principal'>,
  { outline }: CourseNow,
  asked: string,
) {
  const pageId = asked.toLowerCase();
  const isHere = outline.modules.some(({ items }) => items.some((item) => item.pageId === pageId));
  const page = isHere ? await findPage(db, organisationId, pageId) : undefined;
  if (!page) {
    throw REFUSALS.noPage();
  }
  return page;
}

/** A page of a course, and what it says once the part that was sent is written anew. */
export async function rewritten(
  by: Pick<By, 'db' | 'principal'>,
  now: CourseNow,
  { params, body: { pageRevision, ...part } }: ChangeOf<'page'>,
) {
  const page = await pageIn(by, now, params.pageId);
  if (page.revision !== pageRevision) {
    throw REFUSALS.pageChanged();
  }
  return { page, doc: docWithPart(page.doc, part, pageFromMarkdown) };
}

/** Writes one part of a page anew. A page that is published or changed meanwhile is refused. */
export async function rewritePage(by: By, change: ChangeOf<'page'>) {
  const now = await readCourseNow(by, change.params.courseId);
  if (now.course.published) {
    throw REFUSALS.published();
  }
  const { page, doc } = await rewritten(by, now, change);
  return saved(await savePage(by.db, by.principal.organisationId, page, written(doc)));
}

/** The page of a new lesson, or one in place of a page that learners have open. */
export const keepPage = async ({ db, principal }: By, doc: PageDoc) =>
  saved(await addPage(db, principal.organisationId, written(doc)));
