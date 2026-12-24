import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * A company that is moving to a server of its own. The admin's code works once. It is traded for
 * a key that the new LMS keeps until the move ends. Only the fingerprint of either is stored.
 */
export const companyMoves = pgTable(
  'company_moves',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    startedBy: uuid('started_by').notNull(),
    codeHash: text('code_hash').notNull().unique(),
    codeExpiresAt: at('code_expires_at').notNull(),
    keyHash: text('key_hash').unique(),
    /** When a new LMS used the code. */
    connectedAt: at('connected_at'),
    /**
     * The same moment as the company's `closed_at` until the move is finished, so a cancel reopens
     * only what a move closed.
     */
    pausedAt: at('paused_at'),
    /** The new LMS is the one in use from here on. This one stays closed. */
    finishedAt: at('finished_at'),
    canceledAt: at('canceled_at'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('company_moves_one_at_a_time')
      .on(t.organisationId)
      .where(sql`${t.canceledAt} is null`),
    index('company_moves_started_by').on(t.startedBy),
    foreignKey({
      name: 'company_moves_started_by_organisation_fk',
      columns: [t.startedBy, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check(
      'company_moves_key_with_connection',
      sql`(${t.keyHash} is null) = (${t.connectedAt} is null)`,
    ),
    check(
      'company_moves_connected_before_paused',
      sql`${t.pausedAt} is null or ${t.connectedAt} is not null`,
    ),
    check(
      'company_moves_paused_before_finished',
      sql`${t.finishedAt} is null or ${t.pausedAt} is not null`,
    ),
  ],
);
