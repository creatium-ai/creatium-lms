import { z } from 'zod';
import { PictureBody } from '../brand.js';

/**
 * The photos a course can be given, by the names they are stored under: a name never changes and
 * is never used for another photo. The order decides which one a course without a choice shows,
 * so a new one changes the picture of courses nobody chose one for.
 */
export const COVER_PHOTOS = [
  'two-people-plans',
  'desk-forest',
  'notebook-window',
  'team-table',
  'two-people-notes',
  'desk-sunset',
  'phone-notes',
  'laptop-window',
] as const;
export const CoverPhoto = z.enum(COVER_PHOTOS);
export type CoverPhoto = z.infer<typeof CoverPhoto>;

/**
 * The picture chosen for a course. At most one of the two is set, and then `thumbnailUrl` is null.
 * With none of the three, a page shows one of the photos, picked by the course's name.
 */
export const CourseCover = z.object({
  /** One of `COVER_PHOTOS`; any text, because a newer API may know more of them. */
  coverPhoto: z.string().nullable(),
  /** An uploaded picture, new each time it is replaced. The course's `/picture` has the file. */
  coverVersion: z.guid().nullable(),
});
export type CourseCover = z.infer<typeof CourseCover>;

/** An upload can replace only the version the editor saw. A first upload has no version yet. */
export const CoursePictureBody = PictureBody.extend({
  coverVersion: z.guid().toLowerCase().nullable().optional(),
});
export type CoursePictureBody = z.infer<typeof CoursePictureBody>;
