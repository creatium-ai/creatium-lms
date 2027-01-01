import type { LessonGrade, NotCorrectable } from '@open-lms/contracts';
import { scoreText, toScores } from '../_scores/score-words';

export const CORRECTION_COPY = {
  details: 'Details',
  loading: 'Loading',
  reported: 'Score from the lesson',
  none: 'No score',
  history: 'Corrections',
  score: 'New score, 0 to 100',
  scoreExample: 'For example 85',
  scoreWrong: 'Use a whole number from 0 to 100.',
  reason: 'Reason',
  reasonExample: 'For example: marked again after a talk',
  reasonMissing: 'Say why, in a few words.',
  learnerSees: 'The learner sees the new score and that a trainer changed it, not the reason.',
  save: 'Save score',
  takeBack: 'Use the score from the lesson',
  saving: 'Saving',
  back: 'Back',
  saved: 'Saved.',
  takenBack: 'Correction taken back',
  nobody: 'Name not given',
  gone: 'This score can no longer be opened.',
  changed: 'Someone else changed this score, so nothing was saved. This is what it is now.',
} as const;

/** Nothing for someone who only audits: nobody offered them to change anything. */
export const WHY_NOT: Readonly<Record<NotCorrectable, string | null>> = {
  read_only: null,
  own: 'You cannot correct your own score.',
  not_started: 'This person has not started the lesson, so there is nothing to correct yet.',
  not_accepted:
    'The work for this assignment is not accepted yet. Give the score when you review it.',
};

/** "85%, passed", "17 points so far", or that the lesson gave none. */
export function reportedText(reported: LessonGrade['reported']): string {
  const [score] = reported ? toScores([{ ...reported, item: null }]) : [];
  return score ? scoreText(score) : CORRECTION_COPY.none;
}

export const detailsOf = (lesson: string): string => `Details of ${lesson}`;
