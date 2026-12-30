import { z } from 'zod';
import { isTime } from './audit-time.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';

const id = z.guid();
const count = z.int().nonnegative();
const title = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value))
  .refine(canBeSeen, NOT_SEEN);
const message = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((value) => !value.includes('\u0000'))
  .refine(canBeSeen, NOT_SEEN);
const ahead = 90 * 86_400_000;
const audience = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('everyone') }),
  z.strictObject({ kind: z.literal('team'), id }),
  z.strictObject({ kind: z.literal('course'), id }),
]);

export const CreateNotificationBody = z.strictObject({
  title,
  message,
  audience,
  courseId: id.optional(),
  sendAt: z
    .string()
    .refine(isTime)
    .refine(
      (value) => Date.parse(value) <= Date.now() + ahead,
      'Schedule a notification up to 90 days ahead',
    )
    .optional(),
});
export type CreateNotificationBody = z.infer<typeof CreateNotificationBody>;

export const NotificationParams = z.object({ id });
export const NotificationsQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).max(512).optional(),
});
export type NotificationsQuery = z.infer<typeof NotificationsQuery>;

export const AdminNotification = z.object({
  id,
  title,
  audience: z.object({ kind: z.enum(['everyone', 'team', 'course']), name: z.string() }),
  sendAt: z.string(),
  state: z.enum(['scheduled', 'sent']),
  recipients: count,
  opened: count,
});
export type AdminNotification = z.infer<typeof AdminNotification>;

export const LearnerNotification = z.object({
  id,
  title,
  message,
  when: z.string(),
  opened: z.boolean(),
  courseId: id.optional(),
});
export type LearnerNotification = z.infer<typeof LearnerNotification>;

const nextCursor = z.string().nullable();
export const AdminNotifications = z.object({ items: z.array(AdminNotification), nextCursor });
export const LearnerNotifications = z.object({ items: z.array(LearnerNotification), nextCursor });
export const UnopenedNotifications = z.object({ count });
