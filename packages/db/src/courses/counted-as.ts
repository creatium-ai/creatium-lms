import { sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { stillOpen } from './access.js';
import { renewing } from './renewing.js';

const { attempts, enrolments } = schema;

export const hasCourseAttempt = sql<boolean>`exists (select 1 from ${attempts} mine
  where mine.enrolment_id = ${enrolments.id} and mine.item_id is null)`;

export type CountedAs = 'not_started' | 'in_progress' | 'completed' | 'ended';

/**
 * Which figure counts a course of the person, and so which filter of their list shows it. The one
 * place that decides it: every count, and the list, go by this. Completed is completed, also after
 * the access ended, except while the certificate is renewed: that is work to do. A course that
 * closed before it was completed is neither in progress nor still to start, as nothing can be done
 * in it. For a read of `enrolments` with `courses`.
 */
export const countedAs = sql<CountedAs>`case
  when ${renewing} then 'in_progress'
  when ${enrolments.completedAt} is not null then 'completed'
  when not ${stillOpen(sql`${enrolments}`)} then 'ended'
  when ${hasCourseAttempt} then 'in_progress'
  else 'not_started' end`;

export interface CourseFigures {
  /** All of them. The other four add up to it. */
  total: number;
  notStarted: number;
  inProgress: number;
  completed: number;
  /** Their access ended before they completed it. */
  ended: number;
}

export function figuresOf(rows: readonly { countedAs: CountedAs }[]): CourseFigures {
  const countOf = (as: CountedAs): number => rows.filter((row) => row.countedAs === as).length;
  return {
    total: rows.length,
    notStarted: countOf('not_started'),
    inProgress: countOf('in_progress'),
    completed: countOf('completed'),
    ended: countOf('ended'),
  };
}
