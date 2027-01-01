'use server';

import { PersonPriorLearningParams, PriorLearningReview } from '@open-lms/contracts';
import { sendPriorReview } from '../../../../_api/prior-learning';

/** `changed`: it is another by now. `no_proof`: there is nothing to accept it by. */
export type ReviewAnswer = 'saved' | 'changed' | 'no_proof' | 'failed' | 'lost';

// Server action, so Next.js checks that a call comes from this site before it runs.
export async function reviewPriorLearning(
  id: unknown,
  priorLearningId: unknown,
  input: unknown,
): Promise<ReviewAnswer> {
  const params = PersonPriorLearningParams.safeParse({ id, priorLearningId });
  const body = PriorLearningReview.safeParse(input);
  if (!params.success || !body.success) {
    return 'failed';
  }
  const result = await sendPriorReview(params.data, body.data);
  if (result.ok) {
    return 'saved';
  }
  if (result.kind !== 'conflict') {
    return result.kind === 'not_found' ? 'changed' : 'failed';
  }
  return result.paths?.includes('body.decision') ? 'no_proof' : 'changed';
}
