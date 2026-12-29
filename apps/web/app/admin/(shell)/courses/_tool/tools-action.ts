'use server';

import { loadLessonTools, type LessonTools } from './load';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function lessonToolsAction(): Promise<LessonTools> {
  return loadLessonTools();
}
