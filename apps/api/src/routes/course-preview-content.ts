import {
  type Cmi5Launch,
  type CourseContent,
  type CourseKind,
  type PageDoc,
  type ScormLaunch,
} from '@open-lms/contracts';
import { type PreviewItem, type PreviewVideo } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { toContent } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

/**
 * Whether a lesson of this kind opens in the preview. A coach, a roleplay and an outside tool never
 * do: they keep records of their own, which nobody here could take back.
 */
const OPENS: Record<CourseKind, boolean> = {
  link: true,
  page: true,
  video: true,
  scorm: true,
  cmi5: true,
  lti: false,
  coach: false,
  roleplay: false,
  // The address of a file is its learner's own, and asks for an enrolment.
  file: false,
  // A sign-up belongs to an attempt of a learner.
  session: false,
  // A try belongs to an attempt of a learner.
  questions: false,
  // What is added to it belongs to an attempt of a learner.
  collection: false,
  poll: true,
  // What is handed in belongs to an attempt of a learner.
  assignment: false,
};

/** What a lesson has besides its address. */
export interface Within {
  page?: PageDoc;
  video?: PreviewVideo;
  scorm?: ScormLaunch;
  cmi5?: Cmi5Launch;
}

/** Never half of a lesson: it comes with its words, its file, package or question, or an address. */
function opensWhole(content: CourseContent, { page, video, scorm, cmi5 }: Within): boolean {
  if (!OPENS[content.kind]) {
    return false;
  }
  const isPlayed = [page, video, scorm, cmi5].some((held) => held !== undefined);
  return content.kind === 'poll' || isPlayed || ('url' in content && content.url !== null);
}

export type Found = Extract<PreviewItem, { status: 'found' }>;

const notOpened = () => new ApiError('conflict', 'The preview does not open this lesson');

/** What the lesson opens. Refused when the preview does not open it, or not whole. */
export function contentOf({ course, item }: Found, within: Within): CourseContent {
  const { kind } = item ?? course;
  // Before its content is read: a file has none without its row, and is no missing lesson for that.
  if (kind !== null && !OPENS[kind]) {
    throw notOpened();
  }
  const content = toContent({ ...course, ...item }, within.video?.file);
  if (content === null) {
    throw REFUSED.item_not_found();
  }
  if (!opensWhole(content, within)) {
    throw notOpened();
  }
  return content;
}
