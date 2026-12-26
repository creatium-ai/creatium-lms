import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

/**
 * Where the files of a deleted package still are. Triggers on both package tables write it, as a
 * package also goes with its course or lesson. One that goes with its whole company is not kept.
 * A course that comes from a file notes its files here before they are stored, for later.
 */
export const packageLeftovers = pgTable(
  'package_leftovers',
  {
    /** The `storage_prefix` the package had. */
    storagePrefix: text('storage_prefix').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    removedAt: timestamp('removed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('package_leftovers_organisation').on(t.organisationId),
    index('package_leftovers_removed').on(t.removedAt),
  ],
);
