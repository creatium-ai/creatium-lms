import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { itemTitle } from './names.js';
import { ofAttempt, own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

const OF_A_TOOL = columns(
  `attempt_id score_given score_maximum activity_progress grading_progress scored_at updated_at`,
);

/** What other learners said of it, as the person sees it: without who. */
const RECEIVED = sql`(select jsonb_agg(p.answers order by p.sent_at, p.id) from peer_reviews p
  where p.hand_in_id = hand_ins.id and p.sent_at is not null and p.taken_away_at is null)`;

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
      `id attempt_id number format body handed_in_at decision comment score reviewed_at
       peer_score`,
    ),
    leaves: columns('organisation_id reviewed_by peers_done_at'),
    reads: { reviews_of_learners: RECEIVED },
    whose: ofAttempt,
    large: 10,
  },
  {
    table: schema.peerReviews,
    time: schema.peerReviews.givenAt,
    file: 'learning',
    as: 'reviews_given',
    why: 'the reviews they wrote of the work of other learners. Whose work it was is left out',
    gives: columns('given_at answers sent_at'),
    leaves: columns(
      'id organisation_id hand_in_id reviewer_attempt_id taken_away_at taken_away_by',
    ),
    reads: {
      lesson: itemTitle(sql`(select coalesce(a.item_id, a.past_item_id) from attempts a
        where a.id = reviewer_attempt_id)`),
    },
    whose: ({ userId }) => sql`reviewer_attempt_id in (select a.id from attempts a
      join enrolments e on e.id = a.enrolment_id where e.user_id = ${userId})`,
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
