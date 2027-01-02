import {
  AssignmentInput,
  CaptionLanguage,
  CollectionInput,
  CourseContentInput,
  CreateVideoUploadBody,
  LibraryContentInput,
  MAX_CAPTION_LANGUAGES,
  MAX_FILES_OF_LESSON,
  MAX_SESSION_DATES,
  SessionDateInFile,
  UploadLessonFileQuery,
} from '@open-lms/contracts';
import { z } from 'zod';
import { MAX_COURSE_JSON } from './limits.js';
import { PollInFile } from './poll-in-file.js';
import { QuestionsInFile } from './questions.js';

/** What a course or a lesson plays, as the file of a course says it. */

const inFolder = (pattern: RegExp) => z.string().regex(pattern, 'Not a file of a course file');

const PageFile = inFolder(/^pages\/[1-9]\d{0,3}\.json$/);
export const PictureFile = inFolder(/^pictures\/[1-9]\d{0,4}\.(webp|jpg|png)$/);
const VideoName = inFolder(/^videos\/[1-9]\d{0,2}\.(mp4|webm)$/);
const CaptionsFile = inFolder(/^videos\/[1-9]\d{0,2}\.[A-Za-z0-9-]{2,12}\.vtt$/);
const LessonFileName = inFolder(/^files\/[1-9]\d{0,3}\.(pdf|docx|pptx)$/);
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
const NamedFile = z.strictObject({
  file: LessonFileName,
  /** What its author called it. */
  name: UploadLessonFileQuery.shape.fileName,
});
export type NamedFile = z.infer<typeof NamedFile>;
const UploadedFile = NamedFile.extend({
  kind: z.literal('file'),
  /** The files after the first, of a lesson with several. */
  more: z
    .array(NamedFile)
    .min(1)
    .max(MAX_FILES_OF_LESSON - 1)
    .optional(),
}).refine(
  ({ file, more = [] }) => new Set([file, ...more.map((one) => one.file)]).size === more.length + 1,
  'A file is in this lesson twice',
);

/** A sealed choice can be restored only where its original registration is still live. */
const Tool = z.strictObject({
  kind: z.literal('tool'),
  choice: z.string().max(MAX_COURSE_JSON).optional(),
});

/** A classroom session with the dates that were to come. Nobody who signed up is in the file. */
const Session = z.strictObject({
  kind: z.literal('session'),
  dates: z.array(SessionDateInFile).max(MAX_SESSION_DATES),
});

export const CourseContent = z.discriminatedUnion('kind', [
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
export const ItemContent = z.discriminatedUnion(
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
    Session,
    QuestionsInFile,
    // Groups are of the people of one course, so a file does not name them.
    CollectionInput.omit({ groups: true }),
    AssignmentInput,
    PollInFile,
  ],
  { error: 'A module has no lessons of this kind' },
);
export type ItemContentInFile = z.infer<typeof ItemContent>;

export type Tool = z.infer<typeof Tool>;
/** What a lesson of the new course has too, or the course itself. */
export type ComingAlong = Exclude<ContentInFile | ItemContentInFile, Tool>;
export const isTool = (content: ContentInFile | ItemContentInFile): content is Tool =>
  content.kind === 'tool';
