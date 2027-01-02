'use server';

import { CorrectGradeBody, LessonGradeParams, type LessonGrade } from '@open-lms/contracts';
import { correctLessonGrade, fetchLessonGrade } from '../../../../_api/course-grades';
import { failureOf, type Failure } from '../_actions/outcome';

export type CorrectOutcome = { kind: 'saved'; grade: LessonGrade } | Failure;

/** One score with its corrections. Null when it is gone or could not be read. */
export async function readLessonGrade(input: LessonGradeParams): Promise<LessonGrade | null> {
  const params = LessonGradeParams.safeParse(input);
  if (!params.success) {
    return null;
  }
  const answer = await fetchLessonGrade(params.data);
  return answer.ok ? answer.data : null;
}

export async function correctGrade(
  input: LessonGradeParams,
  correction: CorrectGradeBody,
): Promise<CorrectOutcome> {
  const params = LessonGradeParams.safeParse(input);
  const body = CorrectGradeBody.safeParse(correction);
  if (!params.success || !body.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await correctLessonGrade(params.data, body.data);
  return answer.ok ? { kind: 'saved', grade: answer.data } : failureOf(answer);
}
