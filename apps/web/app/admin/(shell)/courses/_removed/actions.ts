'use server';

import { restoreLesson, type RestoreLessonResult } from './change';
import { loadOlder, type OlderResult } from './load';

// Server actions, so Next.js checks that a call comes from this site before they run.
export async function restoreLessonAction(
  courseId: string,
  itemId: string,
): Promise<RestoreLessonResult> {
  return restoreLesson(courseId, itemId);
}

export async function olderLessonsAction(courseId: string, cursor: string): Promise<OlderResult> {
  return loadOlder(courseId, cursor);
}
