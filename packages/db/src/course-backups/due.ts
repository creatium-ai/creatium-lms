import { sql } from 'drizzle-orm';
import {
  courseBackupChecks as checks,
  courseBackupSettings as settings,
  courses,
} from '../schema.js';

/** When every course of the company gets its next turn. */
export const NEXT_ROUND = sql`${settings.roundAt}
  + case ${settings.every} when 'weekly' then interval '7 days' else interval '1 month' end`;

/**
 * Whether a course waits for its turn in this round. A course made since waits for the next one:
 * most of them are empty in their first minutes. A try that failed is made again after some hours.
 */
export const isDue = sql<boolean>`(${courses.createdAt} <= ${settings.roundAt} and (
  ${checks.courseId} is null or ${checks.checkedAt} < ${settings.roundAt}
  or (${checks.outcome} in ('making', 'failed') and ${checks.checkedAt} < now() - interval '6 hours')))`;
