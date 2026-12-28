'use server';

import { EnrolmentParams, type LessonHistory } from '@open-lms/contracts';
import { fetchLessonHistory } from '../../../../_api/lesson-history';

export async function readLessonHistory(input: EnrolmentParams): Promise<LessonHistory | null> {
  const params = EnrolmentParams.safeParse(input);
  if (!params.success) {
    return null;
  }
  const answer = await fetchLessonHistory(params.data.courseId, params.data.userId);
  return answer.ok ? answer.data : null;
}
