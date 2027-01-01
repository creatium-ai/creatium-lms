import type { SearchParams } from '../../../_community/place';
import { spacePage } from '../../../_community/space-page';
import { DISCUSSION } from '../../../_community/words';
import { learnerPage, learnerTitle } from '../../../_guard/learner-page';

interface Props {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<SearchParams>;
}

export const generateMetadata = learnerTitle<Props>(() => Promise.resolve(DISCUSSION));

export default learnerPage<Props>(async (_who, { params, searchParams }) =>
  spacePage(await searchParams, (await params).courseId),
);
