import { type Section } from './sections.js';

/** What someone scored outside of an assessment. */
export const SCORE_SECTIONS: Readonly<Record<string, Section>> = {
  practice_scores: {
    title: 'Scores with coaches and roleplays',
    columns: [
      ['score', 'Score (0 to 1)'],
      ['recorded_at', 'Recorded'],
    ],
  },
  question_tries: {
    title: 'Answers to the questions of lessons',
    columns: [
      ['number', 'Try'],
      ['score', 'Score (0 to 100)'],
      ['passed', 'Passed'],
      ['started_at', 'Started'],
      ['finished_at', 'Finished'],
    ],
  },
  outside_tool_scores: {
    title: 'Scores in outside tools',
    columns: [
      ['score_given', 'Score'],
      ['score_maximum', 'Out of'],
      ['scored_at', 'Scored'],
    ],
  },
  earlier_outside_tool_scores: {
    title: 'Scores in outside tools before a renewal',
    columns: [
      ['score_given', 'Score'],
      ['score_maximum', 'Out of'],
      ['scored_at', 'Scored'],
    ],
  },
};
