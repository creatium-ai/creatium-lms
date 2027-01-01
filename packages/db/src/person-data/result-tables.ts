import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanAnswers, cleanColumns } from './clean.js';
import { itemTitle } from './names.js';
import { ofAttempt, own, PLACE } from './person-tables.js';
import { type GivenTable, type PersonKey } from './types.js';

const OF_A_TOOL = columns(
  `attempt_id score_given score_maximum activity_progress grading_progress scored_at updated_at`,
);

/** Somebody else is not given what a person picked in a poll that told them no name is shown. */
const pollAnswersOf = (person: PersonKey) =>
  person.isOneself
    ? ofAttempt(person)
    : sql`${ofAttempt(person)} and attempt_id in (select a.id from attempts a
        join course_items i on i.id = coalesce(a.item_id, a.past_item_id)
        where (i.poll ->> 'withNames')::boolean)`;
const POLL_ITEM = sql`(select coalesce(a.item_id, a.past_item_id) from attempts a
  where a.id = attempt_id)`;

/** What other learners said of it, as the person sees it: without who. */
const RECEIVED = sql`(select jsonb_agg(p.answers order by p.sent_at, p.id) from peer_reviews p
  where p.hand_in_id = hand_ins.id and p.sent_at is not null and p.taken_away_at is null)`;

/** What a person picked in polls and handed in, and the scores that outside tools gave them. */
export const RESULT_TABLES: readonly GivenTable[] = [
  {
    table: schema.pollAnswers,
    time: null,
    file: 'learning',
    as: 'poll_answers',
    why: 'what they picked in polls. A poll without names is only in the file they make themselves',
    gives: columns('attempt_id'),
    leaves: columns('organisation_id option_ids counted_option_ids'),
    reads: {
      lesson: itemTitle(POLL_ITEM),
      question: sql`(select i.poll ->> 'question' from course_items i where i.id = ${POLL_ITEM})`,
      picked: sql`(select jsonb_agg(o.one ->> 'text' order by o.at) from course_items i,
        jsonb_array_elements(i.poll -> 'options') with ordinality as o(one, at)
        where i.id = ${POLL_ITEM} and poll_answers.option_ids ? (o.one ->> 'id'))`,
    },
    clean: cleanColumns('question', 'picked'),
    whose: pollAnswersOf,
  },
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
    clean: cleanColumns('body', 'comment', 'reviews_of_learners'),
    whose: ofAttempt,
    large: 10,
  },
  {
    table: schema.gradeCorrections,
    time: schema.gradeCorrections.correctedAt,
    file: 'learning',
    as: 'corrected_scores',
    why: 'their scores that a trainer corrected',
    gives: columns('id attempt_id number score corrected_at'),
    // As for a completion by hand: the reason is for the company, and can name others.
    leaves: columns('organisation_id corrected_by reason'),
    whose: ofAttempt,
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
    // What is in a file stays as it was sent: the page says so.
    clean: cleanColumns('name'),
    whose: ofAttempt,
    large: 1,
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
    clean: cleanAnswers,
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
