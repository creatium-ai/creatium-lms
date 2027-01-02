import type { ContentInFile, CourseFile, ItemContentInFile } from './format.js';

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
const SESSION_VERSION = 10;
const MEETING_ROOM_VERSION = 11;
const QUESTIONS_VERSION = 12;
const COLLECTION_VERSION = 13;
/** What a lesson or a module waits for, besides a day. */
const CONDITIONS_VERSION = 14;
const TEXTS_VERSION = 16;
const ASSIGNMENT_VERSION = 17;
const POLL_VERSION = 18;
const ASSIGNMENT_FILES_VERSION = 19;
/** Knows an assignment that other learners review. */
const PEER_REVIEW_VERSION = 20;
/** It knows how learners see the lessons. */
export const LAYOUT_VERSION = 21;
/** The newest that is read here. */
export const NEWEST_VERSION = LAYOUT_VERSION;

/** What a course says that every LMS with course files can read. */
export const HEADER = { format: FORMAT, version: 1 } as const;

const hasOrder = (content: ContentInFile | ItemContentInFile | null) =>
  content?.kind === 'scorm' && content.prerequisites === true;

type Assignment = Extract<ItemContentInFile, { kind: 'assignment' }>;

/** The kinds that one version brought, whatever is in them. */
const KIND_VERSIONS: Readonly<Partial<Record<ItemContentInFile['kind'], number>>> = {
  'video-file': VIDEO_LESSON_VERSION,
  questions: QUESTIONS_VERSION,
  collection: COLLECTION_VERSION,
  poll: POLL_VERSION,
};

function assignmentVersion({ peerReview, files }: Assignment): number {
  if (peerReview) {
    return PEER_REVIEW_VERSION;
  }
  return files ? ASSIGNMENT_FILES_VERSION : ASSIGNMENT_VERSION;
}

/** The first version that knows what a lesson plays. */
function versionOf(content: ItemContentInFile): number {
  if (hasOrder(content)) {
    return ORDER_VERSION;
  }
  if (content.kind === 'session') {
    return content.dates.some(({ meetingRoom }) => meetingRoom)
      ? MEETING_ROOM_VERSION
      : SESSION_VERSION;
  }
  if (content.kind === 'assignment') {
    return assignmentVersion(content);
  }
  if (content.kind === 'file') {
    return content.more ? SEVERAL_FILES_VERSION : FILE_LESSON_VERSION;
  }
  if (content.kind === 'scorm' && content.page) {
    return WRAPPED_SCORM_VERSION;
  }
  return KIND_VERSIONS[content.kind] ?? HEADER.version;
}

type LessonInFile = NonNullable<CourseFile['modules']>[number]['lessons'][number];
type Marks = Partial<Pick<LessonInFile, 'optional' | 'hidden' | 'opens' | 'textAbove'>> & {
  textBelow?: string;
};

/** The first version that knows what the author set on these lessons and modules. */
function markedVersion(all: readonly Marks[]): number {
  if (all.some(({ textAbove, textBelow }) => textAbove || textBelow)) {
    return TEXTS_VERSION;
  }
  const openings = all.flatMap(({ opens }) => opens ?? []);
  if (openings.length > 0) {
    return openings.some(({ when }) => when) ? CONDITIONS_VERSION : OPENING_VERSION;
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
  const ownVersion = hasOrder(own) ? ORDER_VERSION : HEADER.version;
  const versions = lessons.map(({ content }) => versionOf(content));
  return { ...HEADER, version: Math.max(marked, ownVersion, ...versions) };
}
