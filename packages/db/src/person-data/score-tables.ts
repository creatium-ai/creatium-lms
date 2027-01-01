import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable, type PersonKey } from './types.js';

export const ofAttempt = ({ userId }: PersonKey) =>
  sql`attempt_id in (select a.id from attempts a join enrolments e on e.id = a.enrolment_id
    where e.user_id = ${userId})`;
const OF_A_TOOL = columns(
  `attempt_id score_given score_maximum activity_progress grading_progress scored_at updated_at`,
);

/** How well a person did in practice and in outside tools. */
export const SCORE_TABLES: readonly GivenTable[] = [
  {
    table: schema.launchResults,
    time: schema.launchResults.recordedAt,
    file: 'learning',
    as: 'practice_scores',
    why: 'their scores with coaches and roleplays',
    gives: columns('attempt_id score recorded_at'),
    leaves: columns('launch_id organisation_id'),
    whose: ofAttempt,
  },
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
