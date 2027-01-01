import {
  type HandedInWork,
  type HandIn,
  type HandInFile,
  type HandInRow as HandInListRow,
  type MyHandIns,
  type MyPeerReviews,
} from '@open-lms/contracts';
import {
  type HandInFile as KeptFile,
  type HandInOf,
  type HandInRow,
  type HandInToReview,
  type MyVersion,
  type PeersOfWork,
  type PeerStanding,
  type Received,
  type Work,
} from '@open-lms/db';
import { iso } from './course-shapes.js';

export const toWork = (work: HandedInWork): Work => ({
  format: work.format,
  body: work.format === 'text' ? work.text : work.url,
});

const toFile = ({ contentType: type, ...file }: KeptFile): HandInFile => ({ ...file, type });
const toFiles = (files: readonly KeptFile[]) => files.length > 0 && { files: files.map(toFile) };

const workShown = ({ format, body }: Work): HandIn['work'] =>
  format === 'text' ? { format, text: body } : { format, url: body };

export const toHandIn = ({
  decision,
  reviewedAt,
  files,
  ...row
}: HandInRow & { files: KeptFile[] }): HandIn => ({
  id: row.id,
  number: row.number,
  work: workShown(row),
  ...toFiles(files),
  handedInAt: iso(row.handedInAt),
  review:
    decision && reviewedAt
      ? { decision, comment: row.comment, score: row.score, reviewedAt: iso(reviewedAt) }
      : null,
});

/** Said only of work from before a renewal. */
export const roundOf = ({ earlierRound }: Pick<MyVersion, 'earlierRound'>) =>
  earlierRound && { earlierRound };

interface Mine {
  versions: (MyVersion & { files: KeptFile[] })[];
  files: KeptFile[];
  canHandIn: boolean;
  received?: Received[];
  peer?: PeerStanding;
}

/** What learners said of one version. Nothing here says who, and the page is never told. */
function reviewsOf({ id }: HandInRow, received: readonly Received[]) {
  const reviews = received.filter(({ handInId }) => handInId === id);
  return reviews.length > 0 && { reviews: reviews.map(({ id, answers }) => ({ id, answers })) };
}

const toPeer = ({ toReview, ...standing }: PeerStanding): MyPeerReviews => ({
  ...standing,
  toReview: toReview && { id: toReview.id, work: workShown(toReview) },
});

export const toMyHandIns = ({
  versions,
  files,
  canHandIn,
  received = [],
  peer,
}: Mine): MyHandIns => ({
  items: versions.map((version) => ({
    ...toHandIn(version),
    ...reviewsOf(version, received),
    ...roundOf(version),
  })),
  ...toFiles(files),
  canHandIn,
  ...(peer && { peer: toPeer(peer) }),
});

/** The address is only for someone without a name. */
export const toHandInLearner = ({ id, name, email }: HandInOf['learner']) => ({
  id,
  name,
  email: name === null ? email : null,
});

const STATES = { accept: 'accepted', revise: 'revise' } as const;

const stateOf = ({ decision, peersDoneAt }: HandInRow): HandInListRow['state'] => {
  if (decision) {
    return STATES[decision];
  }
  return peersDoneAt ? 'reviewed' : 'waiting';
};

export const toHandInListRow = ({
  handIn,
  learner,
  lesson,
  asked,
  got,
  ...round
}: HandInOf): HandInListRow => ({
  id: handIn.id,
  number: handIn.number,
  state: stateOf(handIn),
  handedInAt: iso(handIn.handedInAt),
  learner: toHandInLearner(learner),
  lesson,
  ...roundOf(round),
  // Learners review what was handed in first. What comes after that is for the trainer.
  ...(asked !== null && handIn.number === 1 && { peer: { got, asked } }),
});

/**
 * The reviews of learners, for a trainer who may change them or not. With who wrote them, unless
 * the work is the trainer's own: then they are a learner here too.
 */
export const toPeersForTrainer = (
  { peerReview, reviews }: PeersOfWork,
  { versions }: HandInToReview,
  { mayChange, isOwn = false }: { mayChange: boolean; isOwn?: boolean },
) => ({
  asked: peerReview.reviews,
  reviews: reviews.map(({ reviewer, sentAt, ...review }) => ({
    ...review,
    reviewer: isOwn || !reviewer ? null : toHandInLearner(reviewer),
    sentAt: sentAt && iso(sentAt),
  })),
  canTakeAway: mayChange,
  canGive: mayChange && versions[versions.length - 1].decision === null,
});
