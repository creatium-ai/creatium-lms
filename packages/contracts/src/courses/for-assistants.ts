import { z } from 'zod';
import { Course } from './course.js';
import { CourseItem, CourseModule, CourseModules } from './modules.js';
import { LessonPage } from './page.js';

/** Where a person opens the course. Null when the install was not told its web address. */
const CourseLink = z.url().nullable();

/** One course of the list an AI assistant reads. */
export const ListedCourse = Course.pick({ id: true, title: true, published: true }).extend({
  link: CourseLink,
});
export type ListedCourse = z.infer<typeof ListedCourse>;

/** What a lesson is and where it leads, without what only its settings page needs. */
export const LessonForAssistant = CourseItem.pick({
  id: true,
  title: true,
  started: true,
  optional: true,
  hidden: true,
  opens: true,
}).extend({
  kind: z.string(),
  prerequisiteNote: z.string().optional(),
  /** Left out with `url` when the course is too long to answer whole. */
  description: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  /** Only for a page written here: the page to read, and the `revision` a change to it needs. */
  pageId: z.guid().optional(),
  pageRevision: LessonPage.shape.revision.optional(),
  /** Only for an uploaded PDF, Word file or slide deck: what the file is called. */
  fileName: z.string().optional(),
  /** What its other files are called, in order, when it has several. */
  moreFileNames: z.array(z.string()).optional(),
});
export type LessonForAssistant = z.infer<typeof LessonForAssistant>;

/** A whole course in one answer: its details, and its modules and lessons in order. */
export const CourseContentForAssistant = Course.pick({
  id: true,
  title: true,
  description: true,
  objectives: true,
  category: true,
  published: true,
})
  .extend(CourseModules.pick({ revision: true, canChange: true }).shape)
  .extend({
    link: CourseLink,
    /** Stands for the title, description, objectives and category. A change to them needs it. */
    detailsRevision: z.string(),
    modules: z.array(
      CourseModule.pick({ id: true, title: true, hidden: true, opens: true }).extend({
        lessons: z.array(LessonForAssistant),
      }),
    ),
    /** What is missing from this answer because the course is too long, in words. Else null. */
    leftOut: z.string().nullable(),
  });
export type CourseContentForAssistant = z.infer<typeof CourseContentForAssistant>;

/** Which block of the page to start at: 0, or the `nextBlock` of the part before. */
export const PageMarkdownQuery = z.object({ from: z.coerce.number().int().min(0).default(0) });
export type PageMarkdownQuery = z.infer<typeof PageMarkdownQuery>;

/** A written page, or one part of a long one, as Markdown. */
export const PageMarkdown = LessonPage.pick({ id: true, revision: true }).extend({
  markdown: z.string(),
  /** Where the next part starts. Null when this one ends the page. */
  nextBlock: z.int().min(1).nullable(),
});
export type PageMarkdown = z.infer<typeof PageMarkdown>;
