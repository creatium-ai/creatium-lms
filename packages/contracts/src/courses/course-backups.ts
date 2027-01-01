import { z } from 'zod';
import { CourseListQuery } from './course.js';
import { pageOf, PageQuery } from './paging.js';

export const MAX_BACKUPS_KEPT = 12;

export const CourseBackupSettingsBody = z.strictObject({
  /** How often the LMS makes a file of each course by itself. Null turns it off. */
  every: z.enum(['weekly', 'monthly']).nullable(),
  /** So many of these files of one course stay. The next one replaces the oldest of them. */
  keep: z.int().min(1).max(MAX_BACKUPS_KEPT),
});
export type CourseBackupSettingsBody = z.infer<typeof CourseBackupSettingsBody>;

/** What a company chose for its automatic course files. Off until an admin turns them on. */
export const CourseBackupSettings = z.object({
  every: CourseBackupSettingsBody.shape.every,
  /** Null while it is off. */
  keep: CourseBackupSettingsBody.shape.keep.nullable(),
  /** False when this server has nowhere to keep files. */
  available: z.boolean(),
  /** When every course gets its next file. */
  nextAt: z.iso.datetime().nullable(),
  /** Courses that still wait for their file in this round. */
  waiting: z.int().nonnegative(),
  /** Courses that got no file in this round, and the first few of them. */
  notMade: z.object({
    count: z.int().nonnegative(),
    first: z.array(
      z.object({
        id: z.guid(),
        title: z.string(),
        why: z.enum(['too_large', 'no_room', 'failed']),
      }),
    ),
  }),
});
export type CourseBackupSettings = z.infer<typeof CourseBackupSettings>;

/** A course file that the LMS made by itself. It never has learner records. */
export const CourseBackup = z.object({
  id: z.guid(),
  /** What the course was called then. */
  title: z.string(),
  byteSize: z.int().positive(),
  createdAt: z.iso.datetime(),
  /** The course was deleted for good. One that can still be restored counts as there. */
  courseGone: z.boolean(),
});
export type CourseBackup = z.infer<typeof CourseBackup>;

export const CourseBackupsQuery = PageQuery.extend(CourseListQuery.pick({ search: true }).shape);
export type CourseBackupsQuery = z.infer<typeof CourseBackupsQuery>;

/** The newest file comes first. */
export const CourseBackupList = pageOf(CourseBackup);
export type CourseBackupList = z.infer<typeof CourseBackupList>;

export const CourseBackupParams = z.object({ id: z.guid() });
