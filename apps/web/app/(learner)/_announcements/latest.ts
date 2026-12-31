import 'server-only';
import type { LearnerAnnouncement } from '@open-lms/contracts';
import { myAnnouncements } from '../../_api/course-announcements';

export interface LatestNews {
  courseId: string;
  newest: LearnerAnnouncement;
  hasOlder: boolean;
}

/** The newest announcement of a course. A course without one, or one that cannot be read, shows none. */
export async function latestNews(courseId: string): Promise<LatestNews | null> {
  const result = await myAnnouncements({ courseId, limit: '1' }).catch(() => null);
  const newest = result?.ok ? result.data.items[0] : undefined;
  if (!result?.ok || newest === undefined) {
    return null;
  }
  return { courseId, newest, hasOlder: result.data.nextCursor !== null };
}
