import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanColumns } from './clean.js';
import { own } from './person-tables.js';
import { type GivenTable } from './types.js';

/** The reports on progress that a person made, and those they get by email. */
export const REPORT_TABLES: readonly GivenTable[] = [
  {
    table: schema.savedReports,
    time: schema.savedReports.createdAt,
    file: 'person',
    as: 'saved_reports',
    why: 'the progress reports they made',
    gives: columns('name shared created_at updated_at'),
    leaves: columns(
      'id organisation_id owner_id status unit_id group_id course_id fields revision',
    ),
    whose: ({ userId }) => sql`owner_id = ${userId}`,
    clean: cleanColumns('name'),
  },
  {
    table: schema.reportSchedules,
    time: schema.reportSchedules.createdAt,
    file: 'person',
    as: 'reports_by_email',
    why: 'the progress reports they get by email',
    gives: columns('every created_at'),
    leaves: columns('report_id user_id organisation_id code_roles next_at'),
    whose: own,
  },
];
