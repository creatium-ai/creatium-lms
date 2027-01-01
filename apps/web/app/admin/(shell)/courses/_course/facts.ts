import type { AssignmentContent, CollectionContent, CourseContentInput } from '@open-lms/contracts';
import type { ShownContent } from '../../../../_api/course-shape';
import type { PackageKind } from '../../../../_api/package-kind';
import { doneText } from '../_question-lesson/copy';

type Addressed = Exclude<ShownContent, { kind: PackageKind | 'other' }>;

const MINUTE = 60;
const HOUR = 3600;

/** A length or a time spent, as people say it: "12 min 34 s", "1 h 5 min". */
export function readableTime(totalSeconds: number): string {
  const whole = Math.floor(totalSeconds);
  const hours = Math.floor(whole / HOUR);
  const minutes = Math.floor((whole % HOUR) / MINUTE);
  const seconds = whole % MINUTE;
  if (hours > 0) {
    return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  }
  if (minutes > 0) {
    return seconds > 0 ? `${minutes} min ${seconds} s` : `${minutes} min`;
  }
  return `${seconds} s`;
}

// The first ones run on their own server, which tells the LMS when they are done.
const DONE_WHEN = {
  coach: 'Done when the coach sends back a result',
  roleplay: 'Done when the roleplay sends back a result',
  lti: 'Done when the tool sends back a result',
  session: 'Done when a trainer marks the learner present',
  poll: 'Done when the learner sends an answer',
} as const;

export const ON_OPEN = 'Done as soon as the learner opens it';
const ON_CONFIRM = 'Done when the learner says they have finished';

function enoughEntries({
  entriesNeeded,
  approval,
}: Pick<CollectionContent, 'entriesNeeded' | 'approval'>): string {
  const entries = entriesNeeded === 1 ? '1 entry' : `${entriesNeeded} entries`;
  return `Done when ${entries} of the learner ${approval ? 'were approved' : 'are in'}`;
}

const reviewedBy = ({ peerReview }: Pick<AssignmentContent, 'peerReview'>): string =>
  peerReview
    ? 'Done when other learners reviewed it, and the learner reviewed theirs'
    : 'Done when a trainer accepts what was handed in';

/** One thing to read is done when its learner says so, and several files once they are opened. */
const readOf = (content: Extract<Addressed, { kind: 'page' | 'file' }>): string =>
  content.kind === 'file' && content.more?.length ? ON_OPEN : ON_CONFIRM;

/** When a course with an address or a file is done, saved or still being made, as a full thought. */
export function completionOf(content: Addressed | CourseContentInput): string {
  if (content.kind === 'video') {
    return `Done when ${content.completionPercent}% of it has been watched`;
  }
  if (content.kind === 'page' || content.kind === 'file') {
    return readOf(content);
  }
  if (content.kind === 'questions') {
    return doneText(content);
  }
  if (content.kind === 'collection') {
    return enoughEntries(content);
  }
  if (content.kind === 'assignment') {
    return reviewedBy(content);
  }
  if (content.kind !== 'link') {
    return DONE_WHEN[content.kind];
  }
  return content.completionRule === 'on_open' ? ON_OPEN : ON_CONFIRM;
}
