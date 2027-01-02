import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './people.js';

/**
 * Who a person reports to and since when they work here. Both can be empty, and so can the row be
 * missing. A direct manager is a fact about the company and no access: that comes from
 * `role_assignments`, also for the manager of a team.
 */
export const workDetails = pgTable(
  'work_details',
  {
    userId: uuid('user_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    directManagerId: uuid('direct_manager_id'),
    startDate: date('start_date'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: 'work_details_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    // The migration empties only `direct_manager_id`, which Drizzle cannot say: the company stays.
    foreignKey({
      name: 'work_details_direct_manager_organisation_fk',
      columns: [t.directManagerId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('set null'),
    index('work_details_direct_manager')
      .on(t.directManagerId)
      .where(sql`${t.directManagerId} is not null`),
    index('work_details_organisation').on(t.organisationId),
    check('work_details_not_own_manager', sql`${t.directManagerId} <> ${t.userId}`),
  ],
);
