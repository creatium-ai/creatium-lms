import { z } from 'zod';
import { ImportedCourse } from './course-file.js';

/** The file Moodle makes as the backup of a course. Its name ends in `.mbz`. */
export const MOODLE_FILE_TYPE = 'application/vnd.moodle.backup';
/** As many as are named of what was left out. The count says how many there are. */
export const MAX_MOODLE_LEFT_OUT = 200;

export const MOODLE_LEFT_OUT_REASONS = [
  /** An activity that has no like here, such as a quiz or a forum. */
  'activity',
  /** A file of a type that is no lesson here, or that is not what its name says. */
  'file_type',
  'too_large',
  /** The backup names it, and does not have it. */
  'missing',
  /** A link to something other than a web page. */
  'address',
  'empty',
  /** It has more text or more parts than a page can have. */
  'too_long',
  /** A course has no more room for modules or lessons. */
  'no_place',
  /** The page is there, without some pictures, media or files that were in it. */
  'parts',
  /** It is there. Only some people could open it, or from some day, and here that is not set. */
  'restriction',
] as const;

export const MoodleLeftOut = z.object({
  /** The name of its section. Null for what belongs to the course itself. */
  section: z.string().nullable(),
  title: z.string(),
  /** What Moodle calls its kind, such as `quiz`. */
  kind: z.string(),
  why: z.enum(MOODLE_LEFT_OUT_REASONS),
});
export type MoodleLeftOut = z.infer<typeof MoodleLeftOut>;

/** A new draft that was made from a Moodle backup, and what of it is not in the draft. */
export const ImportedMoodleCourse = ImportedCourse.pick({ course: true }).extend({
  leftOut: z.object({
    count: z.int().nonnegative(),
    first: z.array(MoodleLeftOut).max(MAX_MOODLE_LEFT_OUT),
  }),
});
export type ImportedMoodleCourse = z.infer<typeof ImportedMoodleCourse>;
