import { adminPage, adminTitle } from '../../../_guard/admin-page';
import type { AddressParams } from '../_list/list-state';
import { loadPersonView } from '../_person/load';
import { loadOwnFields } from '../_person/load-own-fields';
import { loadPersonCourses } from '../_person/person-courses';
import { loadPersonGroups } from '../_person/person-groups';
import { PersonScreen } from '../_person/PersonScreen';
import { loadTeamRoles } from '../_person/team-roles';

interface PageProps {
  params?: Promise<{ id?: string }>;
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('people');

export default adminPage('people', async ({ me }, props: PageProps | undefined) => {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  const [view, teamRoles, groups, courses, ownFields] = await Promise.all([
    loadPersonView(params?.id),
    loadTeamRoles(me, params?.id),
    loadPersonGroups(me, params?.id),
    loadPersonCourses(me, params?.id),
    loadOwnFields(params?.id),
  ]);
  const viewer = { id: me.id, permissions: me.permissions };
  return (
    <PersonScreen
      view={view}
      viewer={viewer}
      added={query?.added === '1'}
      teamRoles={teamRoles}
      groups={groups}
      courses={courses}
      ownFields={ownFields}
    />
  );
});
