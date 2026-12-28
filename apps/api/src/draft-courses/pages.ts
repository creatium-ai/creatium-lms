import { type PageDoc, pagePictures } from '@open-lms/contracts';
import {
  addPage,
  findCourse,
  findCourseModules,
  findPage,
  savePage,
  type SavePageResult,
} from '@open-lms/db';
import { pageFromMarkdown } from '../lesson-pages/from-markdown/page.js';
import { noSuchCourse } from '../routes/course-shapes.js';
import { type By, type ChangeOf } from './by.js';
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
  const doc = written(docOf(markdown, pageFromMarkdown));
  return addLesson(by, { ...params, ...to }, async () => {
    const page = saved(await addPage(by.db, by.principal.organisationId, doc));
    const content = { kind: 'page', pageId: page.pageId } as const;
    return { item: { title, description, content }, made: page };
  });
}

/** The page as it is kept, only when a lesson of this draft holds it. */
async function pageOfDraft(
  { db, principal: { organisationId } }: By,
  { courseId, pageId: asked }: ChangeOf<'page'>['params'],
) {
  const course = await findCourse(db, organisationId, courseId);
  const found = course && (await findCourseModules(db, organisationId, courseId));
  if (!found) {
    throw noSuchCourse();
  }
  const pageId = asked.toLowerCase();
  const isHere = found.modules.some(({ items }) => items.some((item) => item.pageId === pageId));
  const page = isHere ? await findPage(db, organisationId, pageId) : undefined;
  if (!page) {
    throw REFUSALS.noPage();
  }
  if (course.published) {
    throw REFUSALS.published();
  }
  return page;
}

/** Writes one part of a page anew. A page that is published or changed meanwhile is refused. */
export async function rewritePage(by: By, { params, body }: ChangeOf<'page'>) {
  const { pageRevision, ...part } = body;
  const page = await pageOfDraft(by, params);
  if (page.revision !== pageRevision) {
    throw REFUSALS.pageChanged();
  }
  const doc = docWithPart(page.doc, part, pageFromMarkdown);
  return saved(await savePage(by.db, by.principal.organisationId, page, written(doc)));
}
