import { z } from 'zod';
import { ContentUrl, LinkActivity } from './content.js';
import { CourseParams, Title, UpdateCourseBody } from './course.js';
import { CourseLink, PageMarkdown } from './for-assistants.js';
import { CourseModules, ItemDescription, ModuleParams } from './modules.js';
import { LessonPage, MAX_PAGE_LENGTH } from './page.js';

// What an AI assistant changes in a course that isn't published, one thing at a time. Each change
// sends back the revision it was made from.

export const DraftLessonParams = CourseParams.extend({ lessonId: z.guid() });
export type DraftLessonParams = z.infer<typeof DraftLessonParams>;

export const DraftPageParams = CourseParams.extend({ pageId: z.guid() });
export type DraftPageParams = z.infer<typeof DraftPageParams>;

const isSet = (value: unknown): boolean => value !== undefined;
const NOTHING = { message: 'Nothing to change' };

const { title, description, objectives, category } = UpdateCourseBody.shape;

export const DraftDetailsBody = z
  .strictObject({
    detailsRevision: z.string().min(1).max(64).describe('As get_course_content gave it'),
    title,
    description: description.describe('Replaces the whole text. Empty takes it away'),
    objectives: objectives.describe('Replaces the whole list, one short line each'),
    category: category.describe('A subject or a department. Empty takes it away'),
  })
  .refine(({ detailsRevision: _, ...changes }) => Object.values(changes).some(isSet), NOTHING);
export type DraftDetailsBody = z.infer<typeof DraftDetailsBody>;

const { revision } = CourseModules.shape;
const Revision = revision.describe('The revision of the course, as last given to you');
const Position = z
  .int()
  .min(1)
  .optional()
  .describe('1 is the first place. Left out, it goes to the end');
const ModuleId = z.guid().describe('The module it goes into');

export const DraftModuleBody = z.strictObject({
  revision: Revision,
  title: Title,
  position: Position,
});
export type DraftModuleBody = z.infer<typeof DraftModuleBody>;

/** A change names at least one thing besides the revision it was made from. */
const isChange = ({ revision: _, ...changes }: { revision: number }): boolean =>
  Object.values(changes).some(isSet);
const NewPosition = Position.describe('1 is the first place. Left out, it stays where it is');

export const DraftModuleChangeBody = z
  .strictObject({ revision: Revision, title: Title.optional(), position: NewPosition })
  .refine(isChange, NOTHING);
export type DraftModuleChangeBody = z.infer<typeof DraftModuleChangeBody>;

const NewLesson = {
  revision: Revision,
  moduleId: ModuleId,
  title: Title,
  description: ItemDescription.optional().describe('One or two plain sentences'),
  position: Position,
};

export const DraftLinkBody = z.strictObject({
  ...NewLesson,
  url: ContentUrl.describe('The full address of the web page'),
  activity: LinkActivity.optional().describe(
    'What people do at the address. Left out, it is a web page to read',
  ),
});
export type DraftLinkBody = z.infer<typeof DraftLinkBody>;

/** Each sign of a page can take a backslash in Markdown, so the text can be longer than the page. */
const Markdown = z.string().max(2 * MAX_PAGE_LENGTH);

export const DraftPageLessonBody = z.strictObject({
  ...NewLesson,
  markdown: Markdown.describe('What learners read, in the Markdown that get_lesson_page gives'),
});
export type DraftPageLessonBody = z.infer<typeof DraftPageLessonBody>;

export const DraftPageBody = z.strictObject({
  pageRevision: LessonPage.shape.revision.describe('The revision get_lesson_page gave'),
  from: z.int().min(0).default(0).describe('The from this part was read with, 0 for the start'),
  nextBlock: PageMarkdown.shape.nextBlock.describe('The nextBlock that came with this part'),
  markdown: Markdown.describe('The whole part as it should be, with every note left in its place'),
});
export type DraftPageBody = z.infer<typeof DraftPageBody>;

export const DraftLessonBody = z
  .strictObject({
    revision: Revision,
    title: Title.optional(),
    moduleId: ModuleId.optional(),
    position: Position.describe(
      '1 is the first place. Left out, it stays where it is, or goes to the end of the other module you name',
    ),
  })
  .refine(isChange, NOTHING);
export type DraftLessonBody = z.infer<typeof DraftLessonBody>;

const change = <Kind extends string, Params extends z.ZodType, Body extends z.ZodType>(
  kind: Kind,
  params: Params,
  body: Body,
) => z.strictObject({ kind: z.literal(kind), params, body });

/**
 * One change to a course, whole: what it is, where it goes and what was sent. It is plain data, so
 * it can be kept as it is and carried out later.
 */
export const DraftChange = z.discriminatedUnion('kind', [
  change('details', CourseParams, DraftDetailsBody),
  change('new_module', CourseParams, DraftModuleBody),
  change('module', ModuleParams, DraftModuleChangeBody),
  change('new_page_lesson', CourseParams, DraftPageLessonBody),
  change('new_link_lesson', CourseParams, DraftLinkBody),
  change('lesson', DraftLessonParams, DraftLessonBody),
  change('page', DraftPageParams, DraftPageBody),
]);
export type DraftChange = z.infer<typeof DraftChange>;

/** Every answer says where a person can look at the change. */
const Changed = z.object({ courseId: z.guid(), link: CourseLink });

export const ChangedDetails = Changed.extend({ detailsRevision: z.string() });
export type ChangedDetails = z.infer<typeof ChangedDetails>;

export const ChangedModule = Changed.extend({ revision, moduleId: z.guid() });
export type ChangedModule = z.infer<typeof ChangedModule>;

export const ChangedLesson = ChangedModule.extend({ lessonId: z.guid() });
export type ChangedLesson = z.infer<typeof ChangedLesson>;

const page = { pageId: z.guid(), pageRevision: LessonPage.shape.revision };

export const AddedPageLesson = ChangedLesson.extend(page);
export type AddedPageLesson = z.infer<typeof AddedPageLesson>;

export const ChangedPage = Changed.extend(page);
export type ChangedPage = z.infer<typeof ChangedPage>;
