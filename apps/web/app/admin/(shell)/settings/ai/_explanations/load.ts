import 'server-only';
import type { LessonExplanations } from '@open-lms/contracts';
import { fetchLessonExplanations } from '../../../../../_api/lesson-explanations';

/** Whether learners may have a lesson explained, or null when it could not be read. */
export async function loadExplanations(): Promise<LessonExplanations | null> {
  const settings = await fetchLessonExplanations();
  return settings.ok ? settings.data : null;
}
