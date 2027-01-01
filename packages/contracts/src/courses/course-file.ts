import { z } from 'zod';
import { Course } from './course.js';
import { CourseKind } from './course-kind.js';
import { LessonOpening } from './modules.js';

/** The file of a whole course, as it is downloaded and taken in again. */
export const COURSE_FILE_TYPE = 'application/zip';
/** The largest one, both ways: a course that would be larger is not made into a file. */
export const COURSE_FILE_MAX_BYTES = 512 * 1024 * 1024;

export const ImportCourseQuery = z.object({
  /**
   * Stands for one press of a person. Sent again with it, the answer is the course that was made the
   * first time. Without it, each file that is sent makes a course. Capitals make no other key.
   */
  key: z.guid().toLowerCase().optional(),
});
export type ImportCourseQuery = z.infer<typeof ImportCourseQuery>;

/**
 * What opened an outside tool. A tool is registered in each LMS, so these lessons are not in the
 * new course. `module` is null for a course that was one tool itself: it has no content yet.
 */
const ToolsLeftOut = z.array(z.object({ module: z.string().nullable(), title: z.string() }));

/** What `opens` of another one names it by, in this answer alone. Only where something does. */
const named = { id: z.guid().optional() };

const CheckedLesson = z.object({
  ...named,
  title: z.string(),
  kind: CourseKind,
  optional: z.boolean().optional(),
  hidden: z.boolean().optional(),
  /** When learners can open it. Left out when that is from the start. */
  opens: LessonOpening.optional(),
  /** Set for a lesson with several files. */
  fileCount: z.int().min(2).optional(),
  /** Shown before it in the outline. */
  textAbove: z.string().optional(),
});

/** What a course file would make. Nothing is made, and nothing of the file is kept. */
export const CheckedCourseFile = z.object({
  title: z.string(),
  /** What a course without modules opens. Null when it has modules, or nothing that comes along. */
  kind: CourseKind.nullable(),
  /** The modules with the lessons that come along, in their order. Null for a course without. */
  modules: z
    .array(
      z.object({
        ...named,
        title: z.string(),
        hidden: z.boolean().optional(),
        opens: LessonOpening.optional(),
        /** Shown after its last lesson. */
        textBelow: z.string().optional(),
        lessons: z.array(CheckedLesson),
      }),
    )
    .nullable(),
  toolsLeftOut: ToolsLeftOut,
  /** Its videos or documents are packed, so what they are is only seen when the draft is made. */
  uploadsLater: z.boolean().optional(),
});
export type CheckedCourseFile = z.infer<typeof CheckedCourseFile>;

/** A new draft that was made from a file. */
export const ImportedCourse = z.object({
  course: Course,
  toolsLeftOut: ToolsLeftOut,
  /**
   * Sessions with dates in a meeting room, in a company that has no meeting server. The dates are in
   * the new course, without the room. Left out when there are none.
   */
  roomsLeftOut: z.array(z.object({ module: z.string(), title: z.string() })).optional(),
});
export type ImportedCourse = z.infer<typeof ImportedCourse>;
