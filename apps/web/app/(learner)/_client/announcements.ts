import { LearnerAnnouncements } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

export function readAnnouncements(
  courseId: string,
  cursor: string | null,
): Promise<ClientResult<LearnerAnnouncements>> {
  const from = cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`;
  return callLearnerApi({
    method: 'GET',
    path: `/me/courses/${courseId}/announcements${from}`,
    shape: LearnerAnnouncements,
  });
}
