import 'server-only';
import type { PriorLearning } from '@open-lms/contracts';
import { readMyPriorLearning } from '../_api/prior-learning';

export type MyPriorLearningView = readonly PriorLearning[] | 'failed';

/** For a person's own settings. Undefined with an API that does not know of it yet. */
export async function loadMyPriorLearning(): Promise<MyPriorLearningView | undefined> {
  const answer = await readMyPriorLearning();
  if (answer.ok) {
    return answer.data.items;
  }
  return answer.failure.code === 'not_found' ? undefined : 'failed';
}
