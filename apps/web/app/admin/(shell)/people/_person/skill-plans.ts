import 'server-only';
import { PersonParams, type PersonSkillPlans } from '@open-lms/contracts';
import { fetchSkillPlans } from '../../../../_api/skill-plans';
import { readsProgress, type CoursesViewer } from './person-courses';

export type SkillPlansView =
  | ({ kind: 'plans' } & PersonSkillPlans)
  /** They could not be read just now. The rest of the person's page is still shown. */
  | { kind: 'problem' };

/** The skill plans of a person. Null where there is nothing to see or to start. */
export async function loadSkillPlans(
  viewer: CoursesViewer,
  rawId: unknown,
): Promise<SkillPlansView | null> {
  const params = PersonParams.safeParse({ id: rawId });
  if (!readsProgress(viewer) || !params.success) {
    return null;
  }
  const answer = await fetchSkillPlans(params.data.id);
  if (answer.ok) {
    const { plans, skills, canChange } = answer.data;
    const isEmpty = plans.length === 0 && (!canChange || skills.length === 0);
    return isEmpty ? null : { kind: 'plans', ...answer.data };
  }
  return answer.kind === 'not_found' || answer.kind === 'forbidden' ? null : { kind: 'problem' };
}
