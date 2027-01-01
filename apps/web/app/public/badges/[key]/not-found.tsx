import { WordsCard } from '../../../_badges/PublicBadgeCard';
import { NOT_FOUND } from '../../../_badges/public-page';

/** The same for a page that was turned off and for one that never was. */
export default function Missing() {
  return <WordsCard {...NOT_FOUND} />;
}
