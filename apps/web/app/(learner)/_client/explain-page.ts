import { PageExplanation } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** The lesson in short. The company's AI provider has up to two minutes to answer. */
export const explainPage = (at: string): Promise<ClientResult<PageExplanation>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/courses/${at}/explanation`,
    shape: PageExplanation,
    timeoutMs: 130_000,
  });
