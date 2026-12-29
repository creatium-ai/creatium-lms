import { percentSoFar } from '../../../_ui/percent';
import type { LearnerRow } from './model';

/** The one short thing a list says of a learner. What is behind it is in their own dialog. */
export interface Standing {
  word: string;
  signal?: 'failed' | 'overdue' | 'done';
  tone: 'good' | 'bad' | 'plain';
}

export const hasFailed = ({ scores }: Pick<LearnerRow, 'scores'>): boolean =>
  scores.some(({ verdict }) => verdict === 'failed');

/** Part of the way, so a bar says more than the word alone. */
export const isPartWay = ({ status, share, removed }: LearnerRow): boolean =>
  status === 'in_progress' && percentSoFar(share) > 0 && !removed;

type Rule = readonly [applies: (row: LearnerRow) => boolean, standing: Standing];

/** The first that applies is said: what needs a look comes before how far they are. */
const RULES: readonly Rule[] = [
  [({ removed }) => removed, { word: 'Removed', tone: 'plain' }],
  [hasFailed, { word: 'Failed', signal: 'failed', tone: 'bad' }],
  [({ overdue }) => overdue, { word: 'Overdue', signal: 'overdue', tone: 'bad' }],
  [({ status }) => status === 'completed', { word: 'Done', signal: 'done', tone: 'good' }],
  [({ status }) => status === 'not_started', { word: 'Not started', tone: 'plain' }],
];

export function standingOf(row: LearnerRow): Standing {
  const rule = RULES.find(([applies]) => applies(row));
  if (rule) {
    return rule[1];
  }
  // A link tells nothing between being opened and being completed.
  const percent = percentSoFar(row.share);
  return { word: percent === 0 ? 'Started' : `${percent}%`, tone: 'plain' };
}
