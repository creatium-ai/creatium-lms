import {
  AssignmentInput,
  CaptionLanguage,
  Category,
  ContentUrl,
  CourseContentInput,
  CoverPhoto,
  CreateCourseBody,
  CreateVideoUploadBody,
  Description,
  ItemDescription,
  LessonOpening,
  LibraryContentInput,
  MAX_CAPTION_LANGUAGES,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  NewTitle,
  UploadLessonFileQuery,
} from '@open-lms/contracts';
import { z } from 'zod';
import { MAX_COURSE_JSON } from './limits.js';
import { PollInFile } from './poll-in-file.js';

/**
 * What `course.json` in the file of a course says. The other files have numbers for names, and it
 * names them: nothing in it is an id of ours, and nothing says who made or learned the course.
 */

export const COURSE_JSON = 'course.json';
const FORMAT = 'creatium-lms-course';
/** One more with each change that an older LMS could not read. */
const WRAPPED_SCORM_VERSION = 2;
const VIDEO_LESSON_VERSION = 3;
const FILE_LESSON_VERSION = 4;
export const ORDER_VERSION = 5;
const OPTIONAL_VERSION = 6;
/** Knows what is hidden. */
const HIDDEN_VERSION = 7;
/** Knows when lessons open. */
const OPENING_VERSION = 8;
const ASSIGNMENT_VERSION = 9;
const POLL_VERSION = 10;
/** The newest that is read here. */
export const NEWEST_VERSION = POLL_VERSION;

const inFolder = (pattern: RegExp) => z.string().regex(pattern, 'Not a file of a course file');

const PageFile = inFolder(/^pages\/[1-9]\d{0,3}\.json$/);
export const PictureFile = inFolder(/^pictures\/[1-9]\d{0,4}\.(webp|jpg|png)$/);
const VideoName = inFolder(/^videos\/[1-9]\d{0,2}\.(mp4|webm)$/);
const CaptionsFile = inFolder(/^videos\/[1-9]\d{0,2}\.[A-Za-z0-9-]{2,12}\.vtt$/);
const LessonFileName = inFolder(/^files\/[1-9]\d{0,2}\.(pdf|docx|pptx)$/);
const PackageFolder = inFolder(/^packages\/[1-9]\d{0,2}$/);

const [Link] = CourseContentInput.options;
const [ItemLink, Video, Coach, Roleplay] = LibraryContentInput.options;

const Scorm = z.strictObject({
  kind: z.literal('scorm'),
  package: PackageFolder,
  /** Which lesson of the package it is, as its manifest has it: a package can have several. */
  launch: z.string().min(1),
  prerequisites: z.literal(true).optional(),
  /**
   * Its item in the manifest: two lessons can have one address. Without it, their order says it.
   * Rules need it whole, however long. `check-course.ts` holds the others to `MAX_IDENTIFIER`.
   */
  identifier: z.string().min(1).max(MAX_COURSE_JSON).optional(),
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

/** A PDF, Word file or slide deck. What it is, is told from its bytes and not from its name. */
const UploadedFile = z.strictObject({
  kind: z.literal('file'),
  file: LessonFileName,
  /** What its author called it. */
  name: UploadLessonFileQuery.shape.fileName,
});

/** A sealed choice can be restored only where its original registration is still live. */
const Tool = z.strictObject({
  kind: z.literal('tool'),
  choice: z.string().max(MAX_COURSE_JSON).optional(),
});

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
const ItemContent = z.discriminatedUnion(
  'kind',
  [
    ItemLink,
    Video,
    UploadedVideo,
    UploadedFile,
    ItemScorm,
    Cmi5,
    Page,
    Tool,
    AssignmentInput,
    PollInFile,
  ],
  { error: 'A module has no lessons of this kind' },
);
export type ItemContentInFile = z.infer<typeof ItemContent>;

type Tool = z.infer<typeof Tool>;
/** What a lesson of the new course has too, or the course itself. */
export type ComingAlong = Exclude<ContentInFile | ItemContentInFile, Tool>;
export const isTool = (content: ContentInFile | ItemContentInFile): content is Tool =>
  content.kind === 'tool';

const Lesson = z.strictObject({
  optional: z.boolean().optional(),
  hidden: z.boolean().optional(),
  opens: LessonOpening.optional(),
  title: NewTitle,
  description: ItemDescription,
  content: ItemContent,
});
const Module = z.strictObject({
  title: NewTitle,
  hidden: z.boolean().optional(),
  opens: LessonOpening.optional(),
  lessons: z.array(Lesson).max(MAX_MODULE_ITEMS),
});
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
    version: z.int().min(1).max(NEWEST_VERSION),
    title: NewTitle,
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

/** What a course says that every LMS with course files can read. */
export const HEADER = { format: FORMAT, version: 1 } as const;

const hasOrder = (content: ContentInFile | ItemContentInFile | null) =>
  content?.kind === 'scorm' && content.prerequisites === true;

const KIND_VERSION: Partial<Record<ItemContentInFile['kind'], number>> = {
  'video-file': VIDEO_LESSON_VERSION,
  file: FILE_LESSON_VERSION,
  assignment: ASSIGNMENT_VERSION,
  poll: POLL_VERSION,
};

/** The first version that knows what a lesson plays. */
function versionOf(content: ItemContentInFile): number {
  if (hasOrder(content)) {
    return ORDER_VERSION;
  }
  const isWrapped = content.kind === 'scorm' && content.page !== undefined;
  return isWrapped ? WRAPPED_SCORM_VERSION : (KIND_VERSION[content.kind] ?? HEADER.version);
}

type Marks = Partial<Pick<z.infer<typeof Lesson>, 'optional' | 'hidden' | 'opens'>>;

/** The first version that knows what the author set on these lessons and modules. */
function markedVersion(all: readonly Marks[]): number {
  if (all.some(({ opens }) => opens)) {
    return OPENING_VERSION;
  }
  if (all.some(({ hidden }) => hidden)) {
    return HIDDEN_VERSION;
  }
  return all.some(({ optional }) => optional) ? OPTIONAL_VERSION : HEADER.version;
}

/** Says no newer version than it needs, so that an older LMS takes every file it can read. */
export function headerOf(modules: CourseFile['modules'], own: CourseFile['content'] = null) {
  const lessons = (modules ?? []).flatMap((module) => module.lessons);
  const marked = markedVersion([...(modules ?? []), ...lessons]);
  const versions = lessons.map(({ content }) => versionOf(content));
  const ownVersion = hasOrder(own) ? ORDER_VERSION : HEADER.version;
  return { ...HEADER, version: Math.max(ownVersion, marked, ...versions) };
}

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
export function toolsIn(
  { title, content, modules }: CourseFile,
  restored?: ReadonlyMap<string, unknown>,
) {
  const omitted = (tool: Tool) => !tool.choice || !restored?.has(tool.choice);
  if (content && isTool(content) && omitted(content)) {
    return [{ module: null, title }];
  }
  return (modules ?? []).flatMap((module) =>
    module.lessons
      .filter((lesson) => isTool(lesson.content) && omitted(lesson.content))
      .map((lesson) => ({ module: module.title, title: lesson.title })),
  );
}
