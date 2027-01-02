import 'server-only';
import type { MyGlossary } from '@open-lms/contracts';
import { fetchMyGlossary } from '../../_api/course-glossary';

/** The glossary of a course. A failed read never costs anyone the course: nothing is explained. */
export async function loadMyGlossary(courseId: string): Promise<MyGlossary | null> {
  const answer = await fetchMyGlossary(courseId).catch(() => null);
  return answer?.ok ? answer.data : null;
}
