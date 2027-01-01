import { MyGlossary, type NewTermBody } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** Sends a term to the authors of a course. Answers the glossary as it is then. */
export const suggestTerm = (
  courseId: string,
  body: NewTermBody,
): Promise<ClientResult<MyGlossary>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/courses/${courseId}/glossary`,
    body,
    shape: MyGlossary,
  });
