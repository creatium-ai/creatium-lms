import { z } from 'zod';
import { AskTotal, ListTotal } from '../list-total.js';
import { ContentUrl, CourseContent, CourseContentInput, CourseKind } from './content.js';
import { CourseWas } from './course-was.js';
import { CourseCover, CoverPhoto } from './cover.js';
import { OutlineLayout } from './outline-layout.js';
import { pageOf, PageQuery } from './paging.js';
import { canBeSeen, NOT_SEEN } from '../seen-name.js';

export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_CATEGORY_LENGTH = 60;
export const MAX_OBJECTIVES = 8;
export const MAX_OBJECTIVE_LENGTH = 160;

const LINE_BREAKS = new Set([0x09, 0x0a, 0x0d]);

// A NUL cannot be stored, and other control characters have no place in a text.
function hasControl(value: string, allowLineBreaks: boolean): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const control = code < 0x20 || code === 0x7f;
    if (control && !(allowLineBreaks && LINE_BREAKS.has(code))) {
      return true;
    }
  }
  return false;
}

export const oneLine = (value: string): boolean => !hasControl(value, false);
/** Tabs and line breaks may stay. */
export const manyLines = (value: string): boolean => !hasControl(value, true);
export const NO_CONTROL = 'Control characters are not allowed';

export const Title = z.string().trim().min(1).max(MAX_TITLE_LENGTH).refine(oneLine, NO_CONTROL);
/** For what is made. A change is held against the title there is, see `requireSeen`. */
export const NewTitle = Title.refine(canBeSeen, NOT_SEEN);
export const Description = z
  .string()
  .trim()
  .max(MAX_DESCRIPTION_LENGTH)
  .refine(manyLines, NO_CONTROL)
  .nullable();
// What the course is filed under: a subject, or a department. Empty is the same as none.
export const Category = z.string().trim().max(MAX_CATEGORY_LENGTH).refine(oneLine, NO_CONTROL);
/** What people learn in the course, a short line each, in the author's order. Empty lines are dropped. */
const Objectives = z
  .array(z.string().trim().max(MAX_OBJECTIVE_LENGTH).refine(oneLine, NO_CONTROL))
  .transform((lines) => lines.filter((line) => line !== ''))
  .refine((lines) => lines.length <= MAX_OBJECTIVES, `At most ${MAX_OBJECTIVES} objectives`);
const Timestamp = z.iso.datetime();
/** A picture on another site, held to the rule of a content address. Null means none. */
const ThumbnailUrl = ContentUrl.nullable();

export const CourseParams = z.object({ courseId: z.guid() });
export type CourseParams = z.infer<typeof CourseParams>;

/** `key` stands for one press: asked again with it, the answer is the copy already made. */
export const CopyCourseBody = z.strictObject({ key: z.guid().optional() });
export type CopyCourseBody = z.infer<typeof CopyCourseBody>;

const oneCover = (body: { thumbnailUrl?: string | null; coverPhoto?: string | null }): boolean =>
  !(body.thumbnailUrl && body.coverPhoto);
const ONE_COVER = 'A course has one picture: a photo or an address';

/** A course can be created with a title alone; it cannot be published until it has content. */
export const CreateCourseBody = z
  .strictObject({
    title: NewTitle,
    description: Description.optional(),
    objectives: Objectives.optional(),
    category: Category.nullable().optional(),
    content: CourseContentInput.optional(),
    thumbnailUrl: ThumbnailUrl.optional(),
    /** One of the photos that come with the LMS. */
    coverPhoto: CoverPhoto.nullable().optional(),
    /** Its lessons open one after another. Says nothing about a course that is one thing. */
    inOrder: z.boolean().optional(),
    /** How learners see its modules and lessons. Left out: a list of modules. */
    outlineLayout: OutlineLayout.optional(),
    /** Made by the page for one course. Sent again, no second course is made. */
    key: z.guid().toLowerCase().optional(),
    /** Nobody chose that photo, so a picture made for the course may take its place. */
    coverIsDefault: z.boolean().optional(),
  })
  .refine(oneCover, ONE_COVER);
export type CreateCourseBody = z.infer<typeof CreateCourseBody>;

/** A course to be filled in later. It holds no content, so there is nothing to publish yet. */
export const DraftCourseBody = z.strictObject({
  title: Title.describe('The name people will see'),
  description: Description.optional().describe('What the course is about, in a few sentences'),
  objectives: Objectives.optional().describe(
    `What people will be able to do, one short line each, at most ${MAX_OBJECTIVES}`,
  ),
});
export type DraftCourseBody = z.infer<typeof DraftCourseBody>;

export const DraftCourse = z.object({
  id: z.guid(),
  title: z.string(),
  status: z.literal('draft'),
});
export type DraftCourse = z.infer<typeof DraftCourse>;

/** Only the fields sent change. `content` is replaced as a whole. */
export const UpdateCourseBody = z
  .strictObject({
    title: Title.optional(),
    description: Description.optional(),
    /** Replaced as a whole. An empty list takes them away. */
    objectives: Objectives.optional(),
    category: Category.nullable().optional(),
    content: CourseContentInput.optional(),
    /** Setting this or `coverPhoto` takes the place of any other picture, an uploaded one too. */
    thumbnailUrl: ThumbnailUrl.optional(),
    coverPhoto: CoverPhoto.nullable().optional(),
    inOrder: z.boolean().optional(),
    outlineLayout: OutlineLayout.optional(),
    /** Left out, the fields sent are replaced whatever they are now. */
    was: CourseWas.optional(),
    /**
     * Whether learners could see the course when the caller read it. False is refused (409, at
     * `wasPublished`) for a change to one that is published by now. Left out, it goes live at once.
     */
    wasPublished: z.boolean().optional(),
  })
  .refine(oneCover, ONE_COVER)
  .refine(
    ({ was: _was, wasPublished: _wasPublished, ...changes }) =>
      Object.values(changes).some((value) => value !== undefined),
    'Nothing to change',
  );
export type UpdateCourseBody = z.infer<typeof UpdateCourseBody>;

/** Required lessons stay in items. Older responses omit the optional count. */
export const ModuleCounts = z.object({
  modules: z.int().min(0),
  items: z.int().min(0),
  optional: z.int().min(0).optional(),
});
export type ModuleCounts = z.infer<typeof ModuleCounts>;

export const Course = z.object({
  id: z.guid(),
  title: z.string(),
  description: z.string().nullable(),
  /** What people learn in it, a short line each. Empty when the author gave none. */
  objectives: z.array(z.string()),
  category: z.string().nullable(),
  published: z.boolean(),
  content: CourseContent.nullable(),
  thumbnailUrl: z.string().nullable(),
  ...CourseCover.shape,
  /** Left out unless the course is made of modules. Its `content` is then null. */
  moduleCounts: ModuleCounts.optional(),
  /** Whether its lessons open in order. Missing from an API that does not know of it. */
  inOrder: z.boolean().optional(),
  /** How learners see its modules and lessons. Left out: a list of modules. */
  outlineLayout: OutlineLayout.optional().catch(undefined),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Course = z.infer<typeof Course>;

export const YesOrNo = z.enum(['true', 'false']).transform((value) => value === 'true');
/**
 * True for the courses that open one thing of their own, such as an uploaded package. False for
 * those made of modules, and those that have nothing in them yet.
 */
const Single = YesOrNo.optional();

export const CourseListQuery = PageQuery.extend({
  search: z.string().trim().min(1).max(MAX_SEARCH_LENGTH).refine(oneLine, NO_CONTROL).optional(),
  published: YesOrNo.optional(),
  single: Single,
  kind: CourseKind.optional(),
  /** In any letter case. Empty asks for the courses that have none. */
  category: Category.optional(),
  /** Include paths below the named category, such as "Sales / North" under "Sales". */
  includeSubcategories: YesOrNo.optional(),
  /** True for the courses the caller made. One whose maker is not known is nobody's. */
  mine: YesOrNo.optional(),
  total: AskTotal,
});
export type CourseListQuery = z.infer<typeof CourseListQuery>;

export const CourseList = pageOf(Course).extend({ total: ListTotal });
export type CourseList = z.infer<typeof CourseList>;

/** How many courses a section holds: one row on a wide screen, two on a phone. */
export const SECTION_COURSES = 4;

export const CourseCategoryQuery = z.object({ single: Single });
export type CourseCategoryQuery = z.infer<typeof CourseCategoryQuery>;

/** Every category in use, with its first courses. Last, under null, the courses without one. */
export const CourseCategoryList = z.object({
  items: z.array(
    z.object({
      category: z.string().nullable(),
      count: z.int().min(1),
      courses: z.array(Course).max(SECTION_COURSES),
    }),
  ),
});
export type CourseCategoryList = z.infer<typeof CourseCategoryList>;

/** Whether the caller saw a published course. Left out, it is not asked. */
const SeenQuery = z.strictObject({ wasPublished: YesOrNo.optional() });
export const DeleteCourseQuery = SeenQuery;
export type DeleteCourseQuery = z.infer<typeof DeleteCourseQuery>;
/** In the address and not in the body, so that a server from before it still takes the picture. */
export const CoursePictureQuery = SeenQuery;

export const DeletedCourse = z.object({ id: z.guid() });
export type DeletedCourse = z.infer<typeof DeletedCourse>;
