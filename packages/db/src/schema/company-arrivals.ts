import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * A company that is on its way here from another LMS. It belongs to the empty company of the
 * admin who fetches it, and goes with that company at the moment the other one opens.
 */
export const companyArrivals = pgTable(
  'company_arrivals',
  {
    organisationId: uuid('organisation_id')
      .primaryKey()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    adminId: uuid('admin_id').notNull(),
    /** Where the old LMS is. The key is only ever sent there. */
    origin: text('origin').notNull(),
    company: text('company').notNull(),
    sealedKey: text('sealed_key').notNull(),
    sealedWith: text('sealed_with').notNull(),
    /**
     * `finishing`: the old LMS is asked to close for good. `opening`: it said yes, so from here on
     * the move can only go forward. `canceling`: the rows are gone, and the files go next. No other
     * move can begin before that, because its files would have the same places.
     */
    step: text('step', { enum: ['connected', 'copying', 'finishing', 'opening', 'canceling'] })
      .notNull()
      .default('connected'),
    /** The company that arrives, once its own row is here. */
    arrivingId: uuid('arriving_id'),
    /**
     * Who the admin is in the company that arrives. It is known before the old LMS is asked to
     * close, because after its yes nothing may keep the company from opening here.
     */
    personId: uuid('person_id'),
    /** What is copied next. Null: nothing yet, or everything. */
    place: jsonb('place').$type<unknown>(),
    /** What the old LMS counted, by table. */
    counts: jsonb('counts').$type<Record<string, number>>().notNull(),
    files: integer('files').notNull(),
    bytes: bigint('bytes', { mode: 'number' }).notNull(),
    copiedRows: integer('copied_rows').notNull().default(0),
    copiedFiles: integer('copied_files').notNull().default(0),
    /** Why the copy stopped. Null: it goes on by itself. */
    trouble: text('trouble'),
    /** The file it stopped at, in words the admin knows. */
    troubleFile: text('trouble_file'),
    /** The server that copies, and until when no other one may take over. */
    worker: uuid('worker'),
    workerUntil: at('worker_until'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'company_arrivals_admin_organisation_fk',
      columns: [t.adminId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check(
      'company_arrivals_known_step',
      sql`${t.step} in ('connected', 'copying', 'finishing', 'opening', 'canceling')`,
    ),
    check(
      'company_arrivals_worker_for_a_while',
      sql`(${t.worker} is null) = (${t.workerUntil} is null)`,
    ),
  ],
);
