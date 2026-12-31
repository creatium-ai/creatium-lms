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
  if (!result?.ok || result.data.items.length === 0) {
    return null;
  }
  const { items, nextCursor } = result.data;
  return { courseId, newest: items[0], hasOlder: nextCursor !== null };
}
