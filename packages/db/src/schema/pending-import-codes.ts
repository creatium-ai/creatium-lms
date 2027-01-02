import { foreignKey, index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './people.js';

export const pendingImportCodes = pgTable(
  'pending_import_codes',
  {
    organisationId: uuid('organisation_id').notNull(),
    personId: uuid('person_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organisationId, t.personId] }),
    foreignKey({
      name: 'pending_import_codes_person_organisation_fk',
      columns: [t.personId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    index('pending_import_codes_overdue').on(t.organisationId, t.createdAt, t.personId),
  ],
);
