import { sql } from 'drizzle-orm';
import { check, jsonb, text, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { type PeerReviewJson } from './peer-review-json.js';
import { type PollJson } from './poll-json.js';
import { fitsQuestions, questionSetColumn } from './question-set.js';

/** What an item can be. With `lti` it opens an outside tool, which reports to that item alone. */
export const ITEM_KINDS = [
  'link',
  'video',
  'coach',
  'roleplay',
  'scorm',
  'cmi5',
  'page',
  'file',
  'lti',
  'session',
  'questions',
  'collection',
  'assignment',
  'poll',
] as const;

/** What only a few kinds of lesson have. */
export const askedColumns = () => ({
  questionSet: questionSetColumn(),
  /** Only a collection has one: its form and settings, as JSON the API wrote. */
  collection: text('collection'),
  /** Only an assignment has them: what to do, and what learners can hand in, as `text,link`. */
  instructions: text('instructions'),
  handInWays: text('hand_in_ways'),
  /** Only an assignment that other learners review has it. */
  peerReview: jsonb('peer_review').$type<PeerReviewJson>(),
  /** Only a poll has one: what it asks. What people answered is in `poll_answers`. */
  poll: jsonb('poll').$type<PollJson>(),
});

/** Only a lesson of questions has those, and only a collection has a form, which is an object. */
export const askedOfLearners = (t: Record<'collection' | 'kind' | 'questionSet', AnyPgColumn>) => [
  fitsQuestions(t),
  check(
    'course_items_collection_fits_kind',
    sql`(${t.collection} is not null) = (${t.kind} = 'collection')`,
  ),
  check(
    'course_items_collection_is_a_form',
    sql`jsonb_typeof(${t.collection}::jsonb -> 'fields') = 'array'`,
  ),
];

/** What only an assignment has, and what only a poll has. */
export const ownKindChecks = (
  t: Record<'kind' | 'instructions' | 'handInWays' | 'peerReview' | 'poll', AnyPgColumn>,
) => [
  check('course_items_poll_fits_kind', sql`(${t.poll} is not null) = (${t.kind} = 'poll')`),
  check(
    'course_items_peer_review_fits_kind',
    sql`${t.peerReview} is null or ${t.kind} = 'assignment'`,
  ),
  check(
    'course_items_assignment_fits_kind',
    sql`(${t.instructions} is not null) = (${t.kind} = 'assignment')
      and (${t.handInWays} is not null) = (${t.kind} = 'assignment')`,
  ),
  check('course_items_instructions_length', sql`char_length(${t.instructions}) between 1 and 5000`),
  check(
    'course_items_hand_in_ways_known',
    sql`${t.handInWays} ~ '^(text|link|file)(,(text|link|file)){0,2}$'`,
  ),
];
