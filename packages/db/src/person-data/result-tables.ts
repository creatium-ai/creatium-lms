import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { ofAttempt, own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

const OF_A_TOOL = columns(
  `attempt_id score_given score_maximum activity_progress grading_progress scored_at updated_at`,
);

/** What a person handed in, and the scores that outside tools gave them. */
export const RESULT_TABLES: readonly GivenTable[] = [
  {
    table: schema.handIns,
    time: schema.handIns.handedInAt,
    file: 'learning',
    as: 'assignment_hand_ins',
    why: 'what they handed in for assignments, and what came back',
    // The comment is written to them, and the LMS shows it to them. Who reviewed is left out.
    gives: columns(
      `id attempt_id number format body handed_in_at decision comment score reviewed_at`,
    ),
    leaves: columns('organisation_id reviewed_by'),
    whose: ofAttempt,
    large: 10,
  },
  {
    table: schema.handInFiles,
    time: schema.handInFiles.createdAt,
    file: 'learning',
    as: 'assignment_files',
    why: 'the files they sent with that work, as base64',
    gives: columns('id attempt_id hand_in_id name content_type bytes created_at'),
    leaves: ['organisation_id'],
    reads: { bytes: sql`encode(bytes, 'base64')` },
    whose: ofAttempt,
    large: 1,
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
