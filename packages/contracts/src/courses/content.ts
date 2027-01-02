import { z } from 'zod';
import { ltiAssessment } from './assessment.js';
import { AssignmentContent, AssignmentInput } from './assignment-content.js';
import { CollectionContent, CollectionInput } from './collection-form.js';
import { LessonFile, MAX_FILES_OF_LESSON } from './lesson-file.js';
import { PollContent, PollInput } from './poll.js';
import { QuestionSetContent, QuestionSetInput } from './question-set.js';
import { SessionContent, SessionInput } from './session-content.js';

export { COURSE_KINDS, CourseKind } from './course-kind.js';

export const MAX_URL_LENGTH = 2048;
export const MAX_VIDEO_SECONDS = 86_400;
export const DEFAULT_WATCHED_PERCENT = 90;

function parsed(value: string): URL | undefined {
  return URL.canParse(value) ? new URL(value) : undefined;
}

function isOpenableByABrowser(value: string): boolean {
  const url = parsed(value);
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    return false;
  }
  // A browser writes what a host cannot hold, such as a space, as %20. The server refuses it.
  if (url.hostname === '' || url.hostname.includes('%')) {
    return false;
  }
  return url.username === '' && url.password === '';
}

/** An address as it is stored: the way the URL parser writes it out. */
export const storedAddress = (value: string): string => parsed(value)?.href ?? value;

/** An http or https address with no name or password, stored as the URL parser writes it out. */
export const ContentUrl = z
  .string({ error: ({ input }) => (input === undefined ? 'Give an address' : undefined) })
  .max(MAX_URL_LENGTH)
  .refine(isOpenableByABrowser, 'Give a full http or https address, without a name or password')
  .transform(storedAddress)
  .pipe(z.string().max(MAX_URL_LENGTH));

/** A link opens somewhere the LMS cannot see into, so it is done when opened or when confirmed. */
export const LinkCompletionRule = z.enum(['on_confirm', 'on_open']);
export type LinkCompletionRule = z.infer<typeof LinkCompletionRule>;

/** What someone does at a link. Without one it is a web page to read. */
export const LINK_ACTIVITIES = ['video', 'assessment', 'roleplay', 'coach', 'simulation'] as const;
export const LinkActivity = z.enum(LINK_ACTIVITIES);
export type LinkActivity = z.infer<typeof LinkActivity>;

/** Where a link opens: in a new tab, or in a frame inside the course page. */
export const LinkOpening = z.enum(['tab', 'frame']);
export type LinkOpening = z.infer<typeof LinkOpening>;

/** What only a link that is an item has: of a course, or of the library. */
const linkShown = {
  activity: LinkActivity.optional(),
  /** Left out, it opens in a new tab. */
  openIn: LinkOpening.optional(),
  /** Its frame may use the microphone, the camera and the screen. The author says so, no label does. */
  mayRecord: z.boolean().optional(),
};

/** The lessons people talk or show something in: only these may be given `mayRecord`. */
export const RECORDING_ACTIVITIES: readonly LinkActivity[] = ['roleplay', 'coach', 'simulation'];
export const canRecord = ({ activity, openIn }: LinkPlace): boolean =>
  openIn === 'frame' && activity !== undefined && RECORDING_ACTIVITIES.includes(activity);
interface LinkPlace {
  activity?: LinkActivity;
  openIn?: LinkOpening;
}

const Seconds = z.int().min(1).max(MAX_VIDEO_SECONDS);
const Percent = z.int().min(1).max(100);

export const VIDEO_TYPES = ['video/mp4', 'video/webm'] as const;
export const VideoType = z.enum(VIDEO_TYPES);
export type VideoType = z.infer<typeof VideoType>;

/** A course's uploaded file. The length was read from the file, not typed by anyone. */
export const VideoFile = z.object({
  videoId: z.guid(),
  fileName: z.string(),
  byteSize: z.int(),
  contentType: VideoType,
  durationSeconds: Seconds,
  uploadedAt: z.iso.datetime(),
});
export type VideoFile = z.infer<typeof VideoFile>;

const LinkInput = z.strictObject({
  kind: z.literal('link'),
  url: ContentUrl,
  skillIds: z.never().optional(),
  completionRule: LinkCompletionRule.default('on_confirm'),
});

/**
 * A browser shows no http page inside an https one, so a frame needs https. A site can refuse the
 * frame without a word to this page, so opening one never completes it.
 */
export const ItemLinkInput = LinkInput.extend(linkShown)
  .refine(({ url, openIn }) => openIn !== 'frame' || url.startsWith('https:'), {
    path: ['url'],
    message: 'Give an https address to show it inside the course page',
  })
  .refine((link) => !link.mayRecord || canRecord(link), {
    path: ['mayRecord'],
    message: 'Only a roleplay, coach or simulation inside the course page can record',
  })
  .refine(({ openIn, completionRule }) => openIn !== 'frame' || completionRule === 'on_confirm', {
    path: ['completionRule'],
    message: 'Inside the course page, a lesson is done when the learner says so',
  });

const VideoInput = z.strictObject({
  kind: z.literal('video'),
  url: ContentUrl,
  /** Needed before the course can be published: completion is measured against it. */
  durationSeconds: Seconds.nullable().default(null),
  completionPercent: Percent.default(DEFAULT_WATCHED_PERCENT),
});

const CourseTool = z.strictObject({
  kind: z.literal('lti'),
  /** Reference to the verified selection, bound to this author, tool and address. */
  choiceId: z.guid().optional(),
  /** A registered LTI tool of the organisation; the tool reports completion. */
  toolId: z.guid(),
  /** Where in the tool this course or lesson starts. Unset: the tool's own target link. */
  url: ContentUrl.optional(),
});

export const LtiInput = CourseTool.extend(ltiAssessment).refine(
  ({ activity, skillIds }) => skillIds === undefined || activity === 'assessment',
  { path: ['skillIds'], message: 'Only assessments can check skills' },
);

const CourseVideoInput = VideoInput.extend({
  /** Left out to keep the course's uploaded file, and change only the share to watch. */
  url: ContentUrl.optional(),
}).refine((video) => video.url !== undefined || video.durationSeconds === null, {
  message: 'The length of an uploaded file is read from the file',
  path: ['durationSeconds'],
});

/** A SCORM or cmi5 package is not here: it is uploaded, never set by a field. */
export const CourseContentInput = z.discriminatedUnion('kind', [
  LinkInput,
  CourseVideoInput,
  CourseTool,
]);
export type CourseContentInput = z.infer<typeof CourseContentInput>;

/** A page written in the LMS. `pageId` is that of a `LessonPage`. */
export const PageInput = z.strictObject({ kind: z.literal('page'), pageId: z.guid() });

/** An uploaded PDF, Word file or slide deck. `fileId` is that of a `LessonFile`. */
export const FileInput = z.strictObject({ kind: z.literal('file'), fileId: z.guid() });

const areDifferent = ({ fileId, moreFileIds = [] }: { fileId: string; moreFileIds?: string[] }) =>
  new Set([fileId, ...moreFileIds].map((id) => id.toLowerCase())).size === moreFileIds.length + 1;

/**
 * For one item of a course: it can hold several files, in this order after the first. Left out, the
 * others stay as they are while the first is the same.
 */
export const ItemFilesInput = FileInput.extend({
  moreFileIds: z
    .array(z.guid())
    .max(MAX_FILES_OF_LESSON - 1)
    .optional(),
}).refine(areDifferent, { path: ['moreFileIds'], message: 'A file is in this lesson twice' });

/**
 * For an item that already has an uploaded SCORM package: the page around it. The package itself
 * only comes from an upload.
 */
export const PackagedPageInput = z.strictObject({ kind: z.literal('scorm'), pageId: z.guid() });

/** For one item of a course made of modules. */
export const ItemContentInput = z.discriminatedUnion('kind', [
  ItemLinkInput,
  // Without an address the item keeps its uploaded file, as a course does.
  CourseVideoInput,
  PageInput,
  ItemFilesInput,
  PackagedPageInput,
  LtiInput,
  SessionInput,
  QuestionSetInput,
  CollectionInput,
  AssignmentInput,
  PollInput,
]);
export type ItemContentInput = z.infer<typeof ItemContentInput>;

/** A coach or roleplay runs on its own server: `url` is that server, `targetId` its id there. */
const launchedContent = <Kind extends 'coach' | 'roleplay'>(kind: Kind) =>
  z.object({ kind: z.literal(kind), url: z.string(), targetId: z.string().min(1) });

/** Only an item can be one. It is done when the learner says so, and with more files once opened. */
export const FileContent = z.object({
  kind: z.literal('file'),
  file: LessonFile,
  /** The files after the first, in order. Only an item of a course can have them. */
  more: z.array(LessonFile).optional(),
});
export type FileContent = z.infer<typeof FileContent>;

export const CourseContent = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('link'),
    url: z.string(),
    completionRule: LinkCompletionRule,
    ...linkShown,
  }),
  z.object({
    kind: z.literal('video'),
    /** Exactly one of `url` and `file` is set: a video by address, or an uploaded file. */
    url: z.string().nullable(),
    file: VideoFile.nullable(),
    durationSeconds: Seconds.nullable(),
    completionPercent: Percent,
  }),
  launchedContent('coach'),
  launchedContent('roleplay'),
  z.object({ kind: z.literal('lti'), toolId: z.guid(), url: z.string(), ...ltiAssessment }),
  z.object({
    kind: z.literal('scorm'),
    /** An item can have a page around its package. */
    pageId: z.guid().optional(),
    /** Nothing in it says when it is completed, so it is done when opened. Left out for SCORM. */
    untracked: z.literal(true).optional(),
    /** Interactive content made with H5P. */
    format: z.literal('h5p').optional(),
  }),
  z.object({ kind: z.literal('cmi5') }),
  /** Only an item can be one. What is written in it comes with a launch. */
  z.object({ kind: z.literal('page'), pageId: z.guid() }),
  FileContent,
  SessionContent,
  QuestionSetContent,
  CollectionContent,
  AssignmentContent,
  PollContent,
]);
export type CourseContent = z.infer<typeof CourseContent>;
