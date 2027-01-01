'use server';

import {
  AnswerRequestsBody,
  CourseParams,
  JoinRulesEdit,
  type JoinRulesNow,
  type RequestsAnswered,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { answerCourseRequests, saveJoinRules } from '../../../../_api/course-joining';
import { coursePath } from '../_course/model';

export type RulesSaved = { kind: 'saved'; rules: JoinRulesNow } | { kind: 'conflict' | 'failed' };

export async function changeJoinRules(id: string, input: unknown): Promise<RulesSaved> {
  const course = CourseParams.safeParse({ courseId: id });
  const change = JoinRulesEdit.safeParse(input);
  if (!course.success || !change.success) {
    return { kind: 'failed' };
  }
  const result = await saveJoinRules(course.data.courseId, change.data);
  if (!result.ok) {
    return { kind: result.kind === 'conflict' ? 'conflict' : 'failed' };
  }
  revalidatePath(coursePath(course.data.courseId), 'layout');
  return { kind: 'saved', rules: result.data };
}

/** What came of an answer. Null: it is not known, or nothing was done. */
export async function answerRequests(id: string, input: unknown): Promise<RequestsAnswered | null> {
  const course = CourseParams.safeParse({ courseId: id });
  const answer = AnswerRequestsBody.safeParse(input);
  if (!course.success || !answer.success) {
    return null;
  }
  const result = await answerCourseRequests(course.data.courseId, answer.data);
  revalidatePath(coursePath(course.data.courseId), 'layout');
  return result.ok ? result.data : null;
}
