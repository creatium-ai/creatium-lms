import { z } from 'zod';
import { type Permission } from '../access.js';
import { canBeSeen, NOT_SEEN } from '../seen-name.js';
import { CourseParams, manyLines, NO_CONTROL, oneLine } from './course.js';

/** As long as the title of a notification, which it becomes when it is sent as one. */
export const MAX_ANNOUNCEMENT_TITLE = 80;
export const MAX_ANNOUNCEMENT_TEXT = 2000;

/**
 * What someone needs, besides changing courses, to also send one as a notification: the same as
 * for any other notification. The API and the admin pages both ask this list.
 */
export const SENDS_ANNOUNCEMENTS = [
  'courses.manage',
  'platform.manage',
] as const satisfies readonly Permission[];

/** Who is told how many got and opened one: any of these, over the whole company. */
export const SEES_ANNOUNCEMENT_COUNTS = [
  'progress.read',
  'platform.manage',
] as const satisfies readonly Permission[];

const id = z.guid();
const count = z.int().nonnegative();
const words = {
  title: z
    .string()
    .trim()
    .min(1)
    .max(MAX_ANNOUNCEMENT_TITLE)
    .refine(oneLine, NO_CONTROL)
    .refine(canBeSeen, NOT_SEEN),
  text: z
    .string()
    .trim()
    .min(1)
    .max(MAX_ANNOUNCEMENT_TEXT)
    .refine(manyLines, NO_CONTROL)
    .refine(canBeSeen, NOT_SEEN),
};

/** `id` is made by the caller, so asking again after a lost answer adds and sends nothing twice. */
export const CreateAnnouncementBody = z.strictObject({
  id: id.toLowerCase(),
  ...words,
  notify: z.boolean().default(false),
});
export type CreateAnnouncementBody = z.infer<typeof CreateAnnouncementBody>;

/** `was` is what the author saw. A change never sends anything. */
export const EditAnnouncementBody = z.strictObject({
  ...words,
  was: z.strictObject({
    title: z.string().max(MAX_ANNOUNCEMENT_TITLE),
    text: z.string().max(MAX_ANNOUNCEMENT_TEXT),
  }),
});
export type EditAnnouncementBody = z.infer<typeof EditAnnouncementBody>;

export const AnnouncementParams = CourseParams.extend({ announcementId: id });
export const AnnouncementsQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).max(512).optional(),
});
export type AnnouncementsQuery = z.infer<typeof AnnouncementsQuery>;

const nextCursor = z.string().nullable();

/** As people who learn the course see it. */
export const LearnerAnnouncement = z.object({
  id,
  title: z.string(),
  text: z.string(),
  createdAt: z.string(),
});
export type LearnerAnnouncement = z.infer<typeof LearnerAnnouncement>;
export const LearnerAnnouncements = z.object({ items: z.array(LearnerAnnouncement), nextCursor });
export type LearnerAnnouncements = z.infer<typeof LearnerAnnouncements>;

/**
 * As those who may change the course see it. `sent` is null when no notification went out, and
 * without its counts for who may not see them.
 */
export const CourseAnnouncement = LearnerAnnouncement.extend({
  editedAt: z.string().nullable(),
  sent: z
    .object({ at: z.string(), recipients: count.optional(), opened: count.optional() })
    .nullable(),
});
export type CourseAnnouncement = z.infer<typeof CourseAnnouncement>;
export const CourseAnnouncements = z.object({ items: z.array(CourseAnnouncement), nextCursor });
export type CourseAnnouncements = z.infer<typeof CourseAnnouncements>;
