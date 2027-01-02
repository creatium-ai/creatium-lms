import { communityPost } from '../../../../_api/community';
import { askedOf, type SearchParams } from '../../../_community/place';
import { Post } from '../../../_community/Post';
import { TITLE } from '../../../_community/words';
import { learnerFailure, learnerPage, learnerTitle } from '../../../_guard/learner-page';

interface Props {
  params: Promise<{ postId: string }>;
  searchParams: Promise<SearchParams>;
}

export const generateMetadata = learnerTitle<Props>(() => Promise.resolve(TITLE));

export default learnerPage<Props>(async (_who, { params, searchParams }) => {
  const [{ postId }, { cursor }] = [await params, askedOf(await searchParams)];
  const result = await communityPost(postId, cursor);
  return result.ok ? (
    <Post key={postId} post={result.data} isLater={cursor !== undefined} />
  ) : (
    learnerFailure(result.failure)
  );
});
