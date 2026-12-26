import { and, isNotNull, isNull, type SQL } from 'drizzle-orm';
import { enrolments } from '../schema.js';
import { isLate } from './due.js';

export const LEARNER_STATUSES = ['all', 'finished', 'late', 'not_finished'] as const;
/** How someone stands in a course. `not_finished` holds the late ones too. */
export type LearnerStatus = (typeof LEARNER_STATUSES)[number];

const enrolled = isNull(enrolments.removedAt);
const unfinished = and(enrolled, isNull(enrolments.completedAt));

const WHERE: Readonly<Record<LearnerStatus, SQL | undefined>> = {
  // Everyone ever enrolled. Only here are the people who were removed.
  all: undefined,
  finished: and(enrolled, isNotNull(enrolments.completedAt)),
  // Only an unfinished one can be late. Saying so spares the search for a due date of the others.
  late: and(unfinished, isLate),
  not_finished: unfinished,
};

/** For a read of `enrolments`. */
export const standsAs = (status: LearnerStatus = 'all'): SQL | undefined => WHERE[status];
