import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { ofAttempt, own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

const OF_A_TOOL = columns(
  `attempt_id score_given score_maximum activity_progress grading_progress scored_at updated_at`,
);

/** The scores that outside tools gave a person. */
export const RESULT_TABLES: readonly GivenTable[] = [
  {
    table: schema.ltiResults,
    time: schema.ltiResults.scoredAt,
    file: 'learning',
    as: 'outside_tool_scores',
    why: 'their scores in outside tools',
    gives: OF_A_TOOL,
    // Whoever graded wrote the comment, and can have signed it or named others in it.
    leaves: [...PLACE, 'line_item_id', 'comment'],
    whose: own,
  },
  {
    table: schema.ltiEarlierResults,
    time: schema.ltiEarlierResults.scoredAt,
    file: 'learning',
    as: 'earlier_outside_tool_scores',
    why: 'their scores in outside tools from before they renewed a certificate',
    gives: OF_A_TOOL,
    leaves: columns('organisation_id line_item_id comment'),
    whose: ofAttempt,
  },
];
