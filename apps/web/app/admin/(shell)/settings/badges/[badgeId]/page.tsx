import { BadgeParams } from '@open-lms/contracts';
import { fetchBadge } from '../../../../../_api/badges';
import { adminPage, adminTitle } from '../../../../_guard/admin-page';
import { problemOf } from '../../../../_list/problem';
import type { AddressParams } from '../../../../_list/search-state';
import { BadgeGone, BadgeProblem } from '../_screen/BadgeGone';
import { BadgeScreen } from '../_screen/BadgeScreen';
import { loadFormData } from '../_state/form-data';
import { loadBadgePeople } from '../_state/people';

interface Props {
  params: Promise<{ badgeId: string }>;
  searchParams: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('badges');

export default adminPage('badges', async (_context, props: Props | undefined) => {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  const asked = BadgeParams.safeParse({ id: params?.badgeId });
  if (!asked.success) {
    return <BadgeGone />;
  }
  const { id } = asked.data;
  const answer = await fetchBadge(id);
  if (!answer.ok) {
    return answer.kind === 'not_found' ? (
      <BadgeGone />
    ) : (
      <BadgeProblem problem={problemOf(answer)} />
    );
  }
  const [people, form] = await Promise.all([loadBadgePeople(id, query ?? {}), loadFormData()]);
  return <BadgeScreen key={id} badge={answer.data} people={people} {...form} />;
});
