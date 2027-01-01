import { communityPosts, communityReports } from '../../_api/community';
import { askedOf, type SearchParams } from '../_community/place';
import { Space } from '../_community/Space';
import { TITLE } from '../_community/words';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';

interface Props {
  searchParams: Promise<SearchParams>;
}

export const generateMetadata = learnerTitle<Props>(() => Promise.resolve(TITLE));

export default learnerPage<Props>(async (_who, { searchParams }) => {
  const asked = askedOf(await searchParams);
  const page = await communityPosts(asked);
  if (!page.ok) {
    return learnerFailure(page.failure);
  }
  // Without them the posts are still there to read.
  const reports = page.data.moderates ? await communityReports() : null;
  const reported = reports?.ok ? reports.data.items : [];
  return <Space asked={asked} page={page.data} reports={reported} />;
});
