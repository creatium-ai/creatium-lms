import { type AssignmentContent, HAND_IN_WAYS } from '@open-lms/contracts';
import { type PeerReviewJson } from '@open-lms/db';

/** Comes last, and never alone: files go beside a text or a link. */
const FILE = 'file';

/** Other learners get no files: a file can say whose it is. So there, not said means none. */
const filesSaid = ({ files, peerReview }: AssignmentContent): boolean =>
  files !== undefined || peerReview !== undefined;

/** What learners can hand in is kept as one text, such as `text,link,file`. */
export const toAssignmentValues = (content: AssignmentContent) => ({
  kind: 'assignment' as const,
  contentUrl: null,
  completionRule: 'on_result' as const,
  instructions: content.instructions,
  handInWays: [...content.accepts, ...(content.files ? [FILE] : [])].join(','),
  ...(!filesSaid(content) && { filesNotSaid: true as const }),
  peerReview: content.peerReview ?? null,
});

interface AssignmentColumns {
  instructions?: string | null;
  handInWays?: string | null;
  peerReview?: PeerReviewJson | null;
}

export function toAssignment({
  instructions,
  handInWays,
  peerReview,
}: AssignmentColumns): AssignmentContent | null {
  if (!instructions || !handInWays) {
    return null;
  }
  const ways = handInWays.split(',');
  // A way that a newer version of the LMS added is left out: it cannot be handed in here.
  const accepts = HAND_IN_WAYS.filter((way) => ways.includes(way));
  return {
    kind: 'assignment',
    instructions,
    accepts,
    ...(ways.includes(FILE) && { files: true }),
    ...(peerReview && { peerReview }),
  };
}
