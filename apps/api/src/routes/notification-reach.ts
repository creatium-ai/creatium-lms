import { NotificationReach, NotificationReachBody } from '@open-lms/contracts';
import { notificationReach, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';

/** Only reads. It is a POST because up to 500 people do not fit in an address. */
export function registerNotificationReach(api: Api, db: () => Database) {
  api.route({
    method: 'post',
    path: '/admin/notifications/reach',
    access: 'platform.manage',
    body: NotificationReachBody,
    response: NotificationReach,
    errors: ['not_found'],
    handler: async ({ principal, body }) => {
      const reach = await notificationReach(db(), principal.organisationId, body);
      if (!reach) {
        throw new ApiError('not_found', 'The audience or course was not found');
      }
      return reach;
    },
  });
}
