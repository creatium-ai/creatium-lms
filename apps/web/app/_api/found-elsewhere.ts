import 'server-only';
import { LessonSearchQuery } from '@open-lms/contracts';
import type { FoundElsewhere } from '../(learner)/_client/found-elsewhere';
import type { ApiResult } from './call';
import { searchMyPolicies } from './company-policies';
import { searchMyNotifications } from './notifications';

const MOST = 5;

/** The notifications and company policies with these words that the signed-in person may read. */
export async function searchElsewhere(query: URLSearchParams): Promise<ApiResult<FoundElsewhere>> {
  const words = LessonSearchQuery.shape.q.safeParse(query.get('q'));
  if (!words.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  const [notifications, policies] = await Promise.all([
    searchMyNotifications(words.data, MOST),
    searchMyPolicies(words.data),
  ]);
  if (!notifications.ok) {
    return notifications;
  }
  return policies.ok
    ? {
        ok: true,
        data: {
          notifications: notifications.data.items,
          policies: policies.data.items.slice(0, MOST),
        },
      }
    : policies;
}
