import 'server-only';
import type { AskedCourses } from '@open-lms/contracts';
import { fetchAskedCourses } from '../../../../_api/course-joining';
import type { Me } from '../../../../_api/me';
import { abilitiesOf } from '../_course/abilities';

async function read(): Promise<AskedCourses | null> {
  try {
    const answer = await fetchAskedCourses();
    return answer.ok ? answer.data : null;
  } catch {
    return null;
  }
}

/**
 * The courses people ask for. Null for someone who may not answer. A page shows it once it is
 * there and does not wait for it, so what cannot be read is only left out.
 */
export const loadAsked = (me: Me): Promise<AskedCourses | null> | null =>
  abilitiesOf(me.permissions).enrol ? read() : null;
