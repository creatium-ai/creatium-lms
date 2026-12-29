import { PageDoc, type ShownChange } from '@open-lms/contracts';
import { type ChangeOf } from '../../draft-courses/by.js';
import { type CourseNow } from '../../draft-courses/course-now.js';
import { docOf } from '../../draft-courses/page-text.js';
import { rewritten } from '../../draft-courses/pages.js';
import { REFUSALS } from '../../draft-courses/refusals.js';
import { pageFromMarkdown } from '../../lesson-pages/from-markdown/page.js';
import { type Reader } from './by.js';
import { showNewLesson } from './outline.js';

export function showNewPage(now: CourseNow, change: ChangeOf<'new_page_lesson'>): ShownChange {
  const page = docOf(change.body.markdown, pageFromMarkdown);
  const { before, after } = showNewLesson(now, change);
  return { before, after: { ...after, page } };
}

/** A page rewrite cannot replace part of a lesson that now plays something else. */
export function plainPageItems(now: CourseNow, pageId: string): ReadonlySet<string> | null {
  const held = now.outline.modules.flatMap(({ items }) =>
    items.filter((item) => item.pageId === pageId),
  );
  return held.some(({ kind }) => kind !== 'page') ? null : new Set(held.map(({ id }) => id));
}

export async function showPage(
  now: CourseNow,
  change: ChangeOf<'page'>,
  by: Reader,
): Promise<ShownChange> {
  const { page, doc } = await rewritten(by, now, change);
  if (plainPageItems(now, page.id) === null) {
    throw REFUSALS.onlyThere();
  }
  return { before: { page: PageDoc.parse(page.doc) }, after: { page: doc } };
}
