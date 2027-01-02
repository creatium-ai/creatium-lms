import { fetchBadges } from '../../../../_api/badges';
import { loadBrand } from '../../../../_api/brand';
import { badgeColors } from '../../../../_badges/colors';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { problemOf } from '../../../_list/problem';
import { BadgesScreen } from './_screen/BadgesScreen';

export const generateMetadata = adminTitle('badges');

export default adminPage('badges', async ({ entry }) => {
  const [answer, brand] = await Promise.all([fetchBadges(), loadBrand()]);
  return (
    <BadgesScreen
      entry={entry}
      colors={badgeColors(brand.look)}
      view={answer.ok ? { items: answer.data.items } : { problem: problemOf(answer) }}
    />
  );
});
