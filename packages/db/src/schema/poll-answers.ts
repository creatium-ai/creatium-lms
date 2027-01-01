import { sql } from 'drizzle-orm';
import { check, foreignKey, index, jsonb, pgTable, uuid } from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';

/**
 * What one person picked in a poll: the ids of its answers. It hangs on the attempt, so they can
 * see and change it and get it with their own data. Nobody else is shown an answer without names,
 * so it has no time of its own, and no log says what was picked.
 */
export const pollAnswers = pgTable(
  'poll_answers',
  {
    attemptId: uuid('attempt_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    optionIds: jsonb('option_ids').$type<string[]>().notNull(),
    /**
     * For a poll without names: what the results count of this answer. Null while none of this
     * person is counted, and an older one while a change waits for enough new ones. Counted one by one, each change would tell what one person picked.
     */
    countedOptionIds: jsonb('counted_option_ids').$type<string[]>(),
  },
  (t) => [
    foreignKey({
      name: 'poll_answers_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    index('poll_answers_organisation').on(t.organisationId),
    check('poll_answers_picked', sql`jsonb_array_length(${t.optionIds}) between 1 and 10`),
  ],
);
