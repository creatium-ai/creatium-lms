import { PageDoc, type ShownChange } from '@open-lms/contracts';
import { type ChangeOf } from '../../draft-courses/by.js';
import { type CourseNow } from '../../draft-courses/course-now.js';
import { docOf } from '../../draft-courses/page-text.js';
import { rewritten } from '../../draft-courses/pages.js';
import { pageFromMarkdown } from '../../lesson-pages/from-markdown/page.js';
import { type Reader } from './by.js';
import { showNewLesson } from './outline.js';

export function showNewPage(now: CourseNow, change: ChangeOf<'new_page_lesson'>): ShownChange {
  const page = docOf(change.body.markdown, pageFromMarkdown);
  const { before, after } = showNewLesson(now, change);
  return { before, after: { ...after, page } };
}

export async function showPage(
  now: CourseNow,
  change: ChangeOf<'page'>,
  by: Reader,
): Promise<ShownChange> {
  const { page, doc } = await rewritten(by, now, change);
  return { before: { page: PageDoc.parse(page.doc) }, after: { page: doc } };
}
