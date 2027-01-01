import { type ContentInFile, type CourseFile, type ItemContentInFile } from './format.js';

export const FORMAT = 'creatium-lms-course';
/** One more with each change that an older LMS could not read. */
const WRAPPED_SCORM_VERSION = 2;
const VIDEO_LESSON_VERSION = 3;
const FILE_LESSON_VERSION = 4;
export const ORDER_VERSION = 5;
const OPTIONAL_VERSION = 6;
const HIDDEN_VERSION = 7;
const OPENING_VERSION = 8;
const SEVERAL_FILES_VERSION = 9;
/** The numbers from 10 to 15 are kept for other parts of a course. */
const TEXTS_VERSION = 16;
/** The newest that is read here. */
export const NEWEST_VERSION = TEXTS_VERSION;

/** What a course says that every LMS with course files can read. */
export const HEADER = { format: FORMAT, version: 1 } as const;

const hasOrder = (content: ContentInFile | ItemContentInFile | null) =>
  content?.kind === 'scorm' && content.prerequisites === true;

/** The first version that knows what a lesson plays. */
function versionOf(content: ItemContentInFile): number {
  if (hasOrder(content)) {
    return ORDER_VERSION;
  }
  if (content.kind === 'file') {
    return content.more ? SEVERAL_FILES_VERSION : FILE_LESSON_VERSION;
  }
  if (content.kind === 'video-file') {
    return VIDEO_LESSON_VERSION;
  }
  return content.kind === 'scorm' && content.page ? WRAPPED_SCORM_VERSION : HEADER.version;
}

type Lesson = NonNullable<CourseFile['modules']>[number]['lessons'][number];
type Marks = Partial<Pick<Lesson, 'optional' | 'hidden' | 'opens' | 'textAbove'>> & {
  textBelow?: string;
};

/** The first version that knows what the author set on these lessons and modules. */
function markedVersion(all: readonly Marks[]): number | undefined {
  if (all.some(({ textAbove, textBelow }) => textAbove || textBelow)) {
    return TEXTS_VERSION;
  }
  if (all.some(({ opens }) => opens)) {
    return OPENING_VERSION;
  }
  if (all.some(({ hidden }) => hidden)) {
    return HIDDEN_VERSION;
  }
  return all.some(({ optional }) => optional) ? OPTIONAL_VERSION : undefined;
}

/** Says no newer version than it needs, so that an older LMS takes every file it can read. */
export function headerOf(modules: CourseFile['modules'], own: CourseFile['content'] = null) {
  const lessons = (modules ?? []).flatMap((module) => module.lessons);
  const versions = lessons.map(({ content }) => versionOf(content));
  const marked = markedVersion([...(modules ?? []), ...lessons]);
  if (marked) {
    versions.push(marked);
  }
  const ownVersion = hasOrder(own) ? ORDER_VERSION : HEADER.version;
  return { ...HEADER, version: Math.max(ownVersion, ...versions) };
}
