import 'server-only';
import { PersonParams, type PersonPriorLearning } from '@open-lms/contracts';
import { fetchPriorLearning } from '../../../../_api/prior-learning';
import { readsProgress, type CoursesViewer } from './person-courses';

export type PriorLearningView =
  | ({ kind: 'given' } & PersonPriorLearning)
  /** It could not be read just now. The rest of the person's page is still shown. */
  | { kind: 'problem' };

/** What a person learned elsewhere. Null while there is none that the viewer may see. */
export async function loadPriorLearning(
  viewer: CoursesViewer,
  rawId: unknown,
): Promise<PriorLearningView | null> {
  const params = PersonParams.safeParse({ id: rawId });
  if (!readsProgress(viewer) || !params.success) {
    return null;
  }
  const answer = await fetchPriorLearning(params.data.id);
  if (answer.ok) {
    return answer.data.items.length === 0 ? null : { kind: 'given', ...answer.data };
  }
  return answer.kind === 'not_found' || answer.kind === 'forbidden' ? null : { kind: 'problem' };
}
