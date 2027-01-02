import { and, eq, sql } from 'drizzle-orm';
import { attempts, pollAnswers, type PollJson } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { rowsOf } from '../raw.js';
import { answersTo, type PollPlace } from './together.js';

/** How everyone answered. Every answer of the poll is here, also one that nobody picked. */
export interface PollCounts {
  answered: number;
  counts: { optionId: string; count: number }[];
}

/** What the learner picked, and the results where they may see those. */
export interface MyPollState {
  optionIds: string[];
  results: PollCounts | null;
}

interface CountRow {
  answered: number;
  picked: Record<string, number>;
}

/**
 * Everyone's answers together, always of the whole course. Counted for one team, or without the
 * people who left, the difference would tell what one person picked. For the same reason a poll
 * without names counts only answers that enough people gave together.
 */
export async function countPoll(
  db: Database,
  place: PollPlace,
  { options, withNames }: PollJson,
): Promise<PollCounts> {
  const counted = withNames ? sql`option_ids` : sql`counted_option_ids`;
  const [row] = await rowsOf<CountRow>(
    db,
    sql`with given as (
          select one.${counted} as picks from (${answersTo(place)}) as one
          where one.${counted} is not null),
        picked as (
          select one.id, count(*)::int as "count"
          from given, jsonb_array_elements_text(given.picks) as one(id) group by one.id)
        select (select count(*)::int from given) as "answered",
          coalesce((select jsonb_object_agg(picked.id, picked."count") from picked), '{}'::jsonb)
            as "picked"`,
  );
  return {
    answered: row.answered,
    counts: options.map((option) => ({ optionId: option.id, count: row.picked[option.id] ?? 0 })),
  };
}

/** A poll as the person of this attempt sees it. */
export async function pollStateOf(
  db: Database,
  item: PollPlace,
  poll: PollJson,
  attemptId: string,
): Promise<MyPollState> {
  const [given] = await db
    .select({ optionIds: pollAnswers.optionIds })
    .from(pollAnswers)
    .innerJoin(attempts, eq(attempts.id, pollAnswers.attemptId))
    .where(
      and(
        eq(pollAnswers.attemptId, attemptId),
        eq(pollAnswers.organisationId, item.organisationId),
        eq(attempts.itemId, item.id),
      ),
    );
  const shows = given !== undefined && poll.showResults === 'after_answer';
  return {
    optionIds: given?.optionIds ?? [],
    results: shows ? await countPoll(db, item, poll) : null,
  };
}
