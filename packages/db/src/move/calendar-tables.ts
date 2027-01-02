import * as schema from '../schema.js';
import { columns, type MovedTable } from './types.js';

/** What a company put in its calendar, and who sees it. */
export const CALENDAR_TABLES: readonly MovedTable[] = [
  {
    table: schema.calendarEvents,
    moves: columns(
      `id organisation_id title all_day starts_at ends_at time_zone place link note audience
       course_id revision import_uid import_part import_hash created_at updated_at`,
    ),
  },
  {
    table: schema.calendarEventAudience,
    moves: columns('id organisation_id event_id group_id org_unit_id'),
  },
];
