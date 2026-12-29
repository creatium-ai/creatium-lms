import { type SQL, sql } from 'drizzle-orm';

interface Sent {
  positionSeconds: number;
  reportSequence?: number;
}

/** Resume position follows send order when it is known. Credit still follows played time. */
export function resumeState(report: Sent, durationSeconds: SQL, claimed: SQL): SQL {
  const sequence = report.reportSequence;
  const lastSequence = sql`(attempts.state->>'reportSequence')::bigint`;
  const lastWatched = sql`coalesce((attempts.state->>'watchedSeconds')::float8, 0)`;
  const newer =
    sequence === undefined
      ? sql`${lastSequence} is null and ${claimed} >= ${lastWatched}`
      : sql`${sequence}::bigint > coalesce(${lastSequence}, 0)`;
  const ordered = sequence === undefined ? sql`` : sql`, 'reportSequence', ${sequence}::bigint`;
  return sql`case when ${newer}
    then attempts.state || jsonb_build_object(
      'positionSeconds', least(${report.positionSeconds}::float8, ${durationSeconds}),
      'watchedSeconds', greatest(${claimed}, ${lastWatched})${ordered})
    else attempts.state end`;
}
