import 'server-only';
import { PersonParams, type PersonSkillEvidence } from '@open-lms/contracts';
import { fetchSkillEvidence } from '../../../../_api/course-skills';
import { readsProgress, type CoursesViewer } from './person-courses';

export type SkillEvidenceView =
  | { kind: 'finished'; courses: PersonSkillEvidence['courses']; more: boolean }
  /** It could not be read just now. The rest of the person's page is still shown. */
  | { kind: 'problem' };

/** The courses a person finished for a skill. Null where there are none the viewer may see. */
export async function loadSkillEvidence(
  viewer: CoursesViewer,
  rawId: unknown,
): Promise<SkillEvidenceView | null> {
  const params = PersonParams.safeParse({ id: rawId });
  if (!readsProgress(viewer) || !params.success) {
    return null;
  }
  const answer = await fetchSkillEvidence(params.data.id);
  if (answer.ok) {
    return answer.data.courses.length > 0 ? { kind: 'finished', ...answer.data } : null;
  }
  return answer.kind === 'not_found' || answer.kind === 'forbidden' ? null : { kind: 'problem' };
}
