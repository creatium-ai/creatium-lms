'use server';

import { NewPriorLearning, PriorLearningParams } from '@open-lms/contracts';
import { addMyPriorLearning, removeMyPriorLearning } from '../_api/prior-learning';

/** The id of the new one. Its file is sent to that. */
export type AddAnswer = { kind: 'saved'; id: string } | { kind: 'full' | 'failed' | 'lost' };
export type RemoveAnswer = 'removed' | 'reviewed' | 'failed' | 'lost';

// Server actions, so Next.js checks that a call comes from this site before it runs.
export async function addPriorLearningAction(input: unknown): Promise<AddAnswer> {
  const body = NewPriorLearning.safeParse(input);
  if (!body.success) {
    return { kind: 'failed' };
  }
  const answer = await addMyPriorLearning(body.data);
  if (answer.ok) {
    // The newest comes first.
    const [added] = answer.data.items;
    return added ? { kind: 'saved', id: added.id } : { kind: 'failed' };
  }
  return { kind: answer.failure.code === 'conflict' ? 'full' : 'failed' };
}

export async function removePriorLearningAction(id: unknown): Promise<RemoveAnswer> {
  const params = PriorLearningParams.safeParse({ priorLearningId: id });
  if (!params.success) {
    return 'failed';
  }
  const answer = await removeMyPriorLearning(params.data.priorLearningId);
  // One that is gone already is what was asked for.
  if (answer.ok || answer.failure.code === 'not_found') {
    return 'removed';
  }
  return answer.failure.code === 'conflict' ? 'reviewed' : 'failed';
}
