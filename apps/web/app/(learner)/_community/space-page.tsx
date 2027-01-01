import 'server-only';
import { communityPosts, communityReports } from '../../_api/community';
import { learnerFailure } from '../_guard/learner-page';
import { type Asked, askedOf, type SearchParams } from './place';
import { Space } from './Space';

/** The page of one space: of the whole company, or of the course with this id. */
export async function spacePage(params: SearchParams, courseId?: string) {
  const asked: Asked = { ...askedOf(params), courseId };
  const page = await communityPosts(asked);
  if (!page.ok) {
    return learnerFailure(page.failure);
  }
  // Without them the posts are still there to read.
  const reports = page.data.moderates ? await communityReports(courseId) : null;
  const reported = reports?.ok ? reports.data.items : [];
  return <Space asked={asked} page={page.data} reports={reported} />;
}
