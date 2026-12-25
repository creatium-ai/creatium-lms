import 'server-only';
import type { MadePicture } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { fetchMadePicture } from '../../../../_api/made-pictures';

const NEW_MS = 5 * 60_000;

/** Whether a picture can be made for this course. Null: not known, so it is not offered. */
export async function loadMaking(courseId: string): Promise<MadePicture | null> {
  const answer = await fetchMadePicture(courseId);
  return answer.ok ? answer.data : null;
}

/** Whether a new course is still getting its picture. Older courses are not asked about. */
export async function isPictureComing({ id, createdAt, coverVersion }: Course): Promise<boolean> {
  const isNew = Date.now() - Date.parse(createdAt) < NEW_MS;
  return isNew && !coverVersion && (await loadMaking(id))?.state === 'making';
}
