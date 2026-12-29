import {
  CaptionLanguage,
  Category,
  ContentUrl,
  CourseContentInput,
  CoverPhoto,
  CreateCourseBody,
  CreateVideoUploadBody,
  Description,
  ItemDescription,
  LibraryContentInput,
  MAX_CAPTION_LANGUAGES,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  SKILL_IDS_MAX,
  SkillNameBody,
  Title,
} from '@open-lms/contracts';
import { z } from 'zod';
import { MAX_IDENTIFIER } from './limits.js';

/**
 * What `course.json` in the file of a course says. The other files have numbers for names, and it
 * names them: nothing in it is an id of ours, and nothing says who made or learned the course.
 */

export const COURSE_JSON = 'course.json';
const FORMAT = 'creatium-lms-course';
/** One more with each change that an older LMS could not read. */
export const WRAPPED_SCORM_VERSION = 2;
export const ASSESSMENT_SKILLS_VERSION = 3;

const inFolder = (pattern: RegExp) => z.string().regex(pattern, 'Not a file of a course file');

const PageFile = inFolder(/^pages\/[1-9]\d{0,3}\.json$/);
export const PictureFile = inFolder(/^pictures\/[1-9]\d{0,4}\.(webp|jpg|png)$/);
const VideoName = inFolder(/^videos\/1\.(mp4|webm)$/);
const CaptionsFile = inFolder(/^videos\/1\.[A-Za-z0-9-]{2,12}\.vtt$/);
const PackageFolder = inFolder(/^packages\/[1-9]\d{0,2}$/);

const [Link] = CourseContentInput.options;
const [ItemLink, Video, Coach, Roleplay] = LibraryContentInput.options;

const Scorm = z.strictObject({
  kind: z.literal('scorm'),
  package: PackageFolder,
  /** Which lesson of the package it is, as its manifest has it: a package can have several. */
  launch: z.string().min(1),
  /** Its item in the manifest: two lessons can have one address. Without it, their order says it. */
  identifier: z.string().min(1).max(MAX_IDENTIFIER).optional(),
});
const ItemScorm = Scorm.extend({ page: PageFile.optional() });
const Cmi5 = z.strictObject({ kind: z.literal('cmi5'), package: PackageFolder });
const Page = z.strictObject({ kind: z.literal('page'), page: PageFile });

const UploadedVideo = z.strictObject({
  kind: z.literal('video-file'),
  file: VideoName,
  /** What its author called it. */
  name: CreateVideoUploadBody.shape.fileName,
  completionPercent: Video.shape.completionPercent,
  captions: z
    .array(z.strictObject({ language: CaptionLanguage, file: CaptionsFile }))
    .max(MAX_CAPTION_LANGUAGES)
    .refine(
      (all) => new Set(all.map(({ language }) => language)).size === all.length,
      'A language is in it twice',
    ),
});

/** An outside tool is registered in each LMS, so it stays behind. That there was one is said. */
const Tool = z.strictObject({ kind: z.literal('tool') });

const CourseContent = z.discriminatedUnion('kind', [
  Link,
  Video,
  Coach,
  Roleplay,
  UploadedVideo,
  Scorm,
  Cmi5,
  Tool,
]);
export type ContentInFile = z.infer<typeof CourseContent>;

/** What a module can have. A coach or roleplay only opens as a whole course. */
const ItemContent = z.discriminatedUnion('kind', [ItemLink, Video, ItemScorm, Cmi5, Page, Tool], {
  error: 'A module has no lessons of this kind',
});
export type ItemContentInFile = z.infer<typeof ItemContent>;

type Tool = z.infer<typeof Tool>;
/** What a lesson of the new course has too, or the course itself, unless it is a video's file. */
export type ComingAlong = Exclude<ContentInFile | ItemContentInFile, Tool | { kind: 'video-file' }>;
export const isTool = (content: ContentInFile | ItemContentInFile): content is Tool =>
  content.kind === 'tool';

const Lesson = z
  .strictObject({
    title: Title,
    description: ItemDescription,
    content: ItemContent,
    skillNames: z.array(SkillNameBody.shape.name).min(1).max(SKILL_IDS_MAX).optional(),
  })
  .refine(({ content }) => !('skillIds' in content), 'Use skill names in a course file')
  .refine(
    ({ content, skillNames }) =>
      !skillNames ||
      isTool(content) ||
      (content.kind === 'link' && content.activity === 'assessment'),
    'Only an assessment can check skills',
  );
const Module = z.strictObject({ title: Title, lessons: z.array(Lesson).max(MAX_MODULE_ITEMS) });
const Modules = z
  .array(Module)
  .max(MAX_COURSE_MODULES)
  .refine(
    (all) => all.reduce((sum, { lessons }) => sum + lessons.length, 0) <= MAX_COURSE_ITEMS,
    `A course holds at most ${MAX_COURSE_ITEMS} lessons`,
  );

/** At most one picture: a photo that comes with the LMS, an address, or a file. */
const Cover = z.union([
  z.strictObject({ photo: CoverPhoto }),
  z.strictObject({ address: ContentUrl }),
  z.strictObject({ picture: PictureFile }),
]);

export const CourseFile = z
  .strictObject({
    format: z.literal(FORMAT),
    version: z.literal([1, WRAPPED_SCORM_VERSION, ASSESSMENT_SKILLS_VERSION]),
    title: Title,
    description: Description,
    objectives: CreateCourseBody.shape.objectives.unwrap(),
    category: Category.nullable(),
    /** Whether its lessons open one after another. */
    inOrder: z.boolean(),
    cover: Cover.nullable(),
    /** What a course without modules opens. */
    content: CourseContent.nullable(),
    /** Null for a course without modules. */
    modules: Modules.nullable(),
  })
  .refine(({ content, modules }) => content === null || modules === null, {
    path: ['content'],
    message: 'A course has modules, or content of its own',
  });
export type CourseFile = z.infer<typeof CourseFile>;

export const HEADER = { format: FORMAT, version: 1 } as const;

/** Whether it says it is a course file, of whichever version. */
export const Header = z.looseObject({ format: z.literal(FORMAT), version: z.int().min(1) });

interface Named {
  title: string;
  content: ContentInFile | ItemContentInFile;
}

/** Everything a course file says a lesson is. A course without modules is one itself. */
export function lessonsOf({ title, content, modules }: CourseFile): Named[] {
  if (modules) {
    return modules.flatMap(({ lessons }) => lessons);
  }
  return content ? [{ title, content }] : [];
}

/** What opened an outside tool, by the names an author knows it by. */
export function toolsIn({ title, content, modules }: CourseFile) {
  if (content && isTool(content)) {
    return [{ module: null, title }];
  }
  return (modules ?? []).flatMap((module) =>
    module.lessons
      .filter((lesson) => isTool(lesson.content))
      .map((lesson) => ({ module: module.title, title: lesson.title })),
  );
}
