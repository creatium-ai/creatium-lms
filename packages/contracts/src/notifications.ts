import { z } from 'zod';
import { isTime } from './audit-time.js';
import { searchText } from './search-text.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';

const id = z.guid();
const count = z.int().nonnegative();
export const MAX_NOTIFICATION_TITLE = 80;
/** One rule for whatever becomes a notification: the inbox reads every title by it again. */
export const NotificationTitle = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NOTIFICATION_TITLE)
  .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value))
  .refine(canBeSeen, NOT_SEEN);
const title = NotificationTitle;
const message = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((value) => !value.includes('\u0000'))
  .refine(canBeSeen, NOT_SEEN);
const name = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value))
  .refine(canBeSeen, NOT_SEEN);
const ahead = 90 * 86_400_000;
const ids = z
  .array(id.toLowerCase())
  .min(1)
  .max(500)
  .refine((values) => new Set(values).size === values.length);
const audience = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('people'), ids }),
  // With the name the sender confirmed, a group renamed since is refused.
  z.strictObject({ kind: z.literal('group'), id, name: name.optional() }),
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

/** Asked before a message with a link goes out. */
export const NotificationReachBody = z.strictObject({ audience, courseId: id });
export type NotificationReachBody = z.infer<typeof NotificationReachBody>;
export const NotificationReach = z.object({
  published: z.boolean(),
  recipients: count,
  /** Of these, the ones who are not on the linked course and get no link to it. */
  notOnCourse: count,
});
export type NotificationReach = z.infer<typeof NotificationReach>;

export const NotificationParams = z.object({ id });
/** `search` finds a few letters anywhere in the title or the message. */
export const NotificationsQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).max(512).optional(),
  search: searchText(100).optional(),
});
export type NotificationsQuery = z.infer<typeof NotificationsQuery>;
/** `id`: only that one. */
export const AdminNotificationsQuery = NotificationsQuery.extend({ id: id.optional() });
export type AdminNotificationsQuery = z.infer<typeof AdminNotificationsQuery>;

export const AdminNotification = z.object({
  id,
  title,
  audience: z.object({
    kind: z.enum(['everyone', 'team', 'course', 'people', 'group']),
    name: z.string(),
  }),
  sendAt: z.string(),
  state: z.enum(['scheduled', 'sent']),
  recipients: count,
  opened: count,
  reminder: z.boolean().optional(),
});
export type AdminNotification = z.infer<typeof AdminNotification>;

export const LearnerNotification = z.object({
  id,
  title,
  message,
  when: z.string(),
  opened: z.boolean(),
  courseId: id.optional(),
  /** For a new message of somebody: the conversation it is in. */
  conversationId: id.optional(),
  /** A post of Community with a new reply, while the person may read it. */
  communityPostId: id.optional(),
});
export type LearnerNotification = z.infer<typeof LearnerNotification>;

const nextCursor = z.string().nullable();
export const AdminNotifications = z.object({ items: z.array(AdminNotification), nextCursor });
export const LearnerNotifications = z.object({ items: z.array(LearnerNotification), nextCursor });
/** `messages`: people here can write to each other. Left out while an admin has that off. */
export const UnopenedNotifications = z.object({ count, messages: z.literal(true).optional() });

export const RenameNotificationGroup = z.strictObject({ name });
export const SaveNotificationGroup = RenameNotificationGroup.extend({ ids });
export const NotificationGroup = z.object({ id, name });
export type NotificationGroup = z.infer<typeof NotificationGroup>;
export const NotificationGroups = z.object({ items: z.array(NotificationGroup) });
export const NotificationPeopleQuery = NotificationsQuery.extend({
  matches: z.enum(['count', 'all']).optional(),
  cursor: z.string().min(1).max(4096).optional(),
  search: z
    .string()
    .trim()
    .max(200)
    .refine((value) => !value.includes('\0'))
    .optional(),
  teamId: id.optional(),
  courseId: id.optional(),
  progress: z.enum(['not_started', 'started', 'finished']).optional(),
})
  .refine((q) => !q.progress || !!q.courseId)
  .refine((q) => q.matches !== 'all' || !q.cursor);
export type NotificationPeopleQuery = z.infer<typeof NotificationPeopleQuery>;
export const NotificationPeople = z.object({
  total: count.optional(),
  items: z.array(
    z.object({ id, name: z.string(), email: z.string(), team: z.string().nullable() }),
  ),
  nextCursor,
});
export type NotificationPeople = z.infer<typeof NotificationPeople>;
export const NotificationResult = z.object({
  title,
  recipients: count,
  opened: count,
  /** Have not opened it and would get a reminder: people who left are not among them. */
  waiting: count,
  started: count.optional(),
  teams: z.array(z.object({ name: z.string(), path: z.string(), percent: count.max(100) })),
  reminder: z.enum(['ready', 'early', 'sent', 'none']),
});
export type NotificationResult = z.infer<typeof NotificationResult>;
