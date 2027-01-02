import { personJob } from '../../organisation/_actions/jobs';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import type { AddressParams } from '../_list/list-state';
import { loadPersonView } from '../_person/load';
import { loadOwnFields } from '../_person/load-own-fields';
import { loadPersonCourses } from '../_person/person-courses';
import { loadPersonGroups } from '../_person/person-groups';
import { PersonScreen } from '../_person/PersonScreen';
import { loadPriorLearning } from '../_person/prior-learning';
import { loadSkillEvidence } from '../_person/skill-evidence';
import { loadSkillPlans } from '../_person/skill-plans';
import { loadTeamRoles } from '../_person/team-roles';

interface PageProps {
  params?: Promise<{ id?: string }>;
  searchParams?: Promise<AddressParams>;
}

async function loadJob(id: string | undefined, permissions: readonly string[]) {
  if (!id || (!permissions.includes('org.manage') && !permissions.includes('progress.read'))) {
    return undefined;
  }
  const result = await personJob(id);
  if (result.ok) {
    return result.data;
  }
  return result.kind === 'not_found' ? undefined : ('error' as const);
}
export const generateMetadata = adminTitle('people');

export default adminPage('people', async ({ me }, props: PageProps | undefined) => {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  const id = params?.id;
  const [view, teamRoles, groups, courses, job, ownFields, priorLearning, evidence, plans] =
    await Promise.all([
      loadPersonView(id),
      loadTeamRoles(me, id),
      loadPersonGroups(me, id),
      loadPersonCourses(me, id),
      loadJob(id, me.permissions),
      loadOwnFields(id),
      loadPriorLearning(me, id),
      loadSkillEvidence(me, id),
      loadSkillPlans(me, id),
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
      job={view.kind === 'person' ? job : undefined}
      priorLearning={priorLearning}
      evidence={evidence}
      plans={plans}
      ownFields={ownFields}
    />
  );
});
