import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const backgroundJobs = pgTable('background_jobs', {
  name: text('name').primaryKey(),
  runId: uuid('run_id').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  outcome: text('outcome', { enum: ['running', 'worked', 'partly', 'failed'] }).notNull(),
  failures: integer('failures').notNull(),
  errorCode: text('error_code'),
  lastSuccess: timestamp('last_success', { withTimezone: true }),
  retryRunId: uuid('retry_run_id'),
});
