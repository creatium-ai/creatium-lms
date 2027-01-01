import { LearnerNotification, MyCompanyPolicy } from '@open-lms/contracts';
import { z } from 'zod';
import { callLearnerApi, type ClientResult } from './learner-api';

/** What has the words that were looked for, besides courses and lessons. */
export const FoundElsewhere = z.object({
  notifications: z.array(LearnerNotification),
  policies: z.array(MyCompanyPolicy),
});
export type FoundElsewhere = z.infer<typeof FoundElsewhere>;

export const findElsewhere = (words: string): Promise<ClientResult<FoundElsewhere>> =>
  callLearnerApi({
    method: 'GET',
    path: `/me/found-elsewhere?${new URLSearchParams({ q: words }).toString()}`,
    shape: FoundElsewhere,
  });
