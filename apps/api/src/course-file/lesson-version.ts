import { type ContentInFile, type ItemContentInFile } from './format.js';

// One more with each change that an older LMS could not read. 6 knows optional lessons, 7 hidden
// ones and 8 when they open, whatever they play.
const FIRST_VERSION = 1;
const WRAPPED_SCORM_VERSION = 2;
const VIDEO_LESSON_VERSION = 3;
const FILE_LESSON_VERSION = 4;
export const ORDER_VERSION = 5;
// 9 to 16 are for what else a course can have.
const ASSIGNMENT_VERSION = 17;
const POLL_VERSION = 18;
const ASSIGNMENT_FILES_VERSION = 19;
/** Knows an assignment that other learners review. */
const PEER_REVIEW_VERSION = 20;
/** The newest that is read here. */
export const NEWEST_VERSION = PEER_REVIEW_VERSION;

export const hasOrder = (content: ContentInFile | ItemContentInFile | null) =>
  content?.kind === 'scorm' && content.prerequisites === true;

const KIND_VERSION: Partial<Record<ItemContentInFile['kind'], number>> = {
  'video-file': VIDEO_LESSON_VERSION,
  file: FILE_LESSON_VERSION,
  assignment: ASSIGNMENT_VERSION,
  poll: POLL_VERSION,
};

/** The first version that knows what a lesson plays. */
export function versionOf(content: ItemContentInFile): number {
  if (hasOrder(content)) {
    return ORDER_VERSION;
  }
  if (content.kind === 'assignment' && content.peerReview) {
    return PEER_REVIEW_VERSION;
  }
  if (content.kind === 'assignment' && content.files) {
    return ASSIGNMENT_FILES_VERSION;
  }
  const isWrapped = content.kind === 'scorm' && content.page !== undefined;
  return isWrapped ? WRAPPED_SCORM_VERSION : (KIND_VERSION[content.kind] ?? FIRST_VERSION);
}
