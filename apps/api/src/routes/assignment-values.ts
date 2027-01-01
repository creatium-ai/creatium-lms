import { type AssignmentContent, HAND_IN_WAYS } from '@open-lms/contracts';

/** Comes last, and never alone: files go beside a text or a link. */
const FILE = 'file';

/** What learners can hand in is kept as one text, such as `text,link,file`. */
export const toAssignmentValues = ({ instructions, accepts, files }: AssignmentContent) => ({
  kind: 'assignment' as const,
  contentUrl: null,
  completionRule: 'on_result' as const,
  instructions,
  handInWays: [...accepts, ...(files ? [FILE] : [])].join(','),
  ...(files === undefined && { filesNotSaid: true as const }),
});

interface AssignmentColumns {
  instructions?: string | null;
  handInWays?: string | null;
}

export function toAssignment({
  instructions,
  handInWays,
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
  };
}
