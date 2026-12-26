'use server';

import { restoreLesson, type RestoreLessonResult } from './change';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function restoreLessonAction(
  courseId: string,
  itemId: string,
): Promise<RestoreLessonResult> {
  return restoreLesson(courseId, itemId);
}
