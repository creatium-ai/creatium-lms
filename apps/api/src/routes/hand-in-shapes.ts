import {
  type HandedInWork,
  type HandIn,
  type HandInRow as HandInListRow,
  type MyHandIns,
} from '@open-lms/contracts';
import { type HandInOf, type HandInRow, type MyVersion, type Work } from '@open-lms/db';
import { iso } from './course-shapes.js';

export const toWork = (work: HandedInWork): Work => ({
  format: work.format,
  body: work.format === 'text' ? work.text : work.url,
});

export const toHandIn = ({ format, body, decision, reviewedAt, ...row }: HandInRow): HandIn => ({
  id: row.id,
  number: row.number,
  work: format === 'text' ? { format, text: body } : { format, url: body },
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
  versions: MyVersion[];
  canHandIn: boolean;
}

export const toMyHandIns = ({ versions, canHandIn }: Mine): MyHandIns => ({
  items: versions.map((version) => ({ ...toHandIn(version), ...roundOf(version) })),
  canHandIn,
});

/** The address is only for someone without a name. */
export const toHandInLearner = ({ id, name, email }: HandInOf['learner']) => ({
  id,
  name,
  email: name === null ? email : null,
});

const STATES = { accept: 'accepted', revise: 'revise' } as const;

export const toHandInListRow = ({
  handIn,
  learner,
  lesson,
  ...round
}: HandInOf): HandInListRow => ({
  id: handIn.id,
  number: handIn.number,
  state: handIn.decision ? STATES[handIn.decision] : 'waiting',
  handedInAt: iso(handIn.handedInAt),
  learner: toHandInLearner(learner),
  lesson,
  ...roundOf(round),
});
