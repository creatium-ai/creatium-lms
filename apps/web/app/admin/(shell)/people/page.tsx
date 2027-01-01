import { adminPage, adminTitle } from '../../_guard/admin-page';
import { abilitiesOf } from '../courses/_course/abilities';
import { PEOPLE_HEADING } from './_copy/people';
import { loadInviteSetup } from './_invite/setup';
import { parseListState, searchRefused, type AddressParams } from './_list/list-state';
import { loadList } from './_list/load';
import { PeopleScreen } from './_list/PeopleScreen';
import { countWaiting } from './_list/waiting';
import { seesEveryone } from './_sections/scope';

interface PageProps {
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('people');

export default adminPage('people', async ({ me }, props: PageProps | undefined) => {
  const params = (await props?.searchParams) ?? {};
  const canInvite = me.permissions.includes('people.manage');
  const [view, invite, waiting] = await Promise.all([
    loadList(parseListState(params)),
    canInvite ? loadInviteSetup(me) : null,
    countWaiting(me.permissions),
  ]);
  return (
    <PeopleScreen
      title={PEOPLE_HEADING}
      view={view}
      invite={invite}
      waiting={waiting}
      teamsOnly={!seesEveryone(me)}
      refusedSearch={searchRefused(params)}
      may={{ enrol: abilitiesOf(me.permissions).enrol, group: canInvite }}
    />
  );
});
