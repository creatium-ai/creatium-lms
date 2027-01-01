'use server';

import { markLesson, unmarkLesson, type LessonMarkResult } from './lesson-mark';

// The server functions a page calls for the mark of one lesson.

export async function markLessonAction(
  lesson: unknown,
  reason: unknown,
): Promise<LessonMarkResult> {
  return markLesson(lesson, reason);
}

export async function unmarkLessonAction(
  lesson: unknown,
  markId: unknown,
): Promise<LessonMarkResult> {
  return unmarkLesson(lesson, markId);
}
