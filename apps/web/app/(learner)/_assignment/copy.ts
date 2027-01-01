import {
  HAND_IN_FILE_LIMITS as LIMITS,
  type HandIn,
  type HandInWay,
  type MyPeerReviews,
} from '@open-lms/contracts';

const MIB = 1024 ** 2;
const MAX_MB = LIMITS.fileBytes / MIB;

export const ASSIGNMENT_COPY = {
  way: 'Hand in',
  text: 'Your answer',
  textExample: 'Write your answer',
  link: 'Link to your work',
  linkExample: 'https://',
  linkHint: 'Check that your trainer can open it.',
  files: 'Files',
  filesHint: `PDF, Word, PowerPoint, Excel, PNG or JPG. Up to ${LIMITS.files} files, ${MAX_MB} MB each.`,
  addFile: 'Add a file',
  addFrom: (place: string): string => `From ${place}`,
  addingFile: 'Adding',
  remove: 'Remove',
  send: 'Hand in',
  sendAgain: 'Hand in again',
  sending: 'Handing in',
  handedIn: 'Your work is handed in.',
  loading: 'Loading your work',
  earlier: 'Earlier versions',
  comment: 'From your trainer',
  earlierRound: 'From before you renewed your certificate.',
} as const;

export const WAY_LABEL: Readonly<Record<HandInWay, string>> = { text: 'Text', link: 'Link' };

export type Trouble = 'no_text' | 'no_link' | 'changed' | 'failed' | 'unread';

export const TROUBLE: Readonly<Record<Trouble, string>> = {
  no_text: 'Write your answer first.',
  no_link: 'Give a full address, such as https://example.com/work.',
  changed: 'This assignment changed just now, so nothing was handed in.',
  failed: 'Not handed in. Your work is still here. Try again.',
  unread: 'Your work could not be loaded.',
};

export type FileTrouble = 'type' | 'size' | 'too_many' | 'full' | 'no_room' | 'closed' | 'failed';

/** What a drive says of its files here. */
export const DRIVE_WORDS = {
  empty: 'No file here that you can hand in.',
  tooLarge: `More than ${MAX_MB} MB`,
} as const;

export const FILE_TROUBLE: Readonly<Record<FileTrouble, string>> = {
  type: 'Choose a PDF, Word, PowerPoint, Excel, PNG or JPG file.',
  size: `Choose files of ${MAX_MB} MB or less.`,
  too_many: `You can hand in up to ${LIMITS.files} files.`,
  full: `Your files for assignments can have ${LIMITS.allFileBytes / MIB} MB together. Give a link instead.`,
  no_room: 'There is no room for more files. Give a link instead, or ask your admin.',
  closed: 'This file could not be added. Load this page again.',
  failed: 'The file did not arrive. Try again.',
};

export const removeText = (name: string): string => `Remove ${name}`;

/** What became of one version, in a word or two. */
export function stateText({ review }: Pick<HandIn, 'review'>): string {
  if (review === null) {
    return 'Waiting for review';
  }
  return review.decision === 'accept' ? 'Accepted' : 'Changes asked';
}

/** The same for work that other learners review, until a trainer answers. */
export function peerState(
  { review, number, earlierRound }: HandIn,
  peer: MyPeerReviews | undefined,
): string | undefined {
  if (!peer || review !== null || number > 1 || earlierRound) {
    return undefined;
  }
  return peer.got < peer.asked ? `${peer.got} of ${peer.asked} reviewed` : 'Reviewed';
}

export const versionText = (number: number): string => `Version ${number}`;
export const scoreText = (score: number): string => `Score: ${score} of 100`;
