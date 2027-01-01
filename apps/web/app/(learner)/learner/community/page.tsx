import type { SearchParams } from '../../_community/place';
import { spacePage } from '../../_community/space-page';
import { TITLE } from '../../_community/words';
import { learnerPage, learnerTitle } from '../../_guard/learner-page';

interface Props {
  searchParams: Promise<SearchParams>;
}

export const generateMetadata = learnerTitle<Props>(() => Promise.resolve(TITLE));

export default learnerPage<Props>(async (_who, { searchParams }) => spacePage(await searchParams));
