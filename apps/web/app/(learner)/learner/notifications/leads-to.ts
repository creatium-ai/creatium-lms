import type { LearnerNotification } from '@open-lms/contracts';
import { peoplePath } from '../../../admin/(shell)/courses/_course/model';
import { coursePath } from '../../_ui/routes';

interface Place {
  label: string;
  path: string;
}

/** What a message opens. Null when it only says something. */
export function leadsTo({ courseId, requestsOf }: LearnerNotification): Place | null {
  if (requestsOf) {
    return { label: 'See requests', path: peoplePath(requestsOf) };
  }
  return courseId ? { label: 'Open course', path: coursePath(courseId) } : null;
}
