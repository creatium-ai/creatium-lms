'use server';

import { AssessmentSkillList, type Skill } from '@open-lms/contracts';
import { callAdminApi } from '../../../../_api/admin-call';

/** Include later pages so a saved selection always has a name. */
export async function assessmentSkills(): Promise<Skill[] | null> {
  const skills: Skill[] = [];
  const query = new URLSearchParams({ limit: '100' });
  for (;;) {
    const answer = await callAdminApi({
      path: `/assessment-skills?${query}`,
      shape: AssessmentSkillList,
    });
    if (!answer.ok) {
      return null;
    }
    const { items, nextCursor } = answer.data;
    skills.push(...items);
    if (!nextCursor) {
      return skills;
    }
    query.set('cursor', nextCursor);
  }
}
