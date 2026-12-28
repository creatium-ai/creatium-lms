'use server';

import { restoreLesson, type RestoreLessonResult } from './change';
import { loadOlder, type PageResult } from './load';

// Server actions, so Next.js checks that a call comes from this site before they run.
export async function restoreLessonAction(
  courseId: string,
  itemId: string,
  removal: string,
  wasPublished?: true,
): Promise<RestoreLessonResult> {
  return restoreLesson(courseId, itemId, removal, wasPublished);
}

export async function olderLessonsAction(courseId: string, cursor: string): Promise<PageResult> {
  return loadOlder(courseId, cursor);
}
