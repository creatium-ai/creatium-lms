import 'server-only';
import { fetchMyWikiDate } from '../../_api/course-wiki';
import { WikiLink } from './WikiLink';

/** The way to the course's wiki, once something is written. A failed read never costs the course. */
export async function loadWikiLink(courseId: string) {
  const answer = await fetchMyWikiDate(courseId).catch(() => null);
  const page = answer?.ok ? answer.data.page : null;
  return page ? <WikiLink courseId={courseId} editedAt={page.editedAt} /> : null;
}
