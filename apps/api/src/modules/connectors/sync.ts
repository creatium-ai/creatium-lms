import { ConnectorError, type RecordConnector, type SourceRecord } from '@open-lms/connectors';
import {
  claimDueConnection,
  CompanyClosedError,
  failSync,
  isStillClaimed,
  personPrincipal,
  removeLateSignIns,
  removeLeftBehind,
  requireOpenCompany,
  resealKey,
  saveSync,
  SYNC_LEASE_MINUTES,
  type ConnectorProblem,
  type Database,
  type DueConnection,
  type NewConnectorRecord,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { jobSchedule } from '../../jobs/track.js';
import { forgetEnded } from './forget-ended.js';
import { openOwn } from './personal.js';
import { type Connectors } from './settings.js';

const DROPPED = 'connector sync dropped: the connection changed';
const LOOK_EVERY_MS = 60_000;
// Ends well before the lease does, so two servers never read for the same connection.
const SYNC_MS = (SYNC_LEASE_MINUTES - 10) * 60_000;
// These can pass without anyone connecting again. While the install key is being changed, a server
// that does not have the new one yet cannot open what another server sealed.
const RETRIED: ReadonlySet<ConnectorProblem> = new Set([
  'unavailable',
  'app_refused',
  'key_unreadable',
]);
// More than a real company has per connection; it keeps one bad read from using up the memory.
const MAX_RECORDS = 200_000;
// So that one slow service does not hold up everyone else's. Few, as each list is held in memory.
const AT_ONCE = 3;

// What comes from someone's own account is for them alone, whatever the connector says.
const toRow = (
  { id, kind, title, url, allowedPrincipals }: SourceRecord,
  userId: string | null,
): NewConnectorRecord => ({
  externalId: id,
  kind,
  title,
  url: url ?? null,
  allowedPrincipals: userId === null ? allowedPrincipals : [personPrincipal(userId)],
});

// The order of the read, except where a connector says when each record changed: one that reads
// several lists would otherwise put all of the first before the latest of the second.
const latestFirst = (records: readonly SourceRecord[]): SourceRecord[] =>
  [...records].sort((a, b) => (b.changedAt?.getTime() ?? 0) - (a.changedAt?.getTime() ?? 0));

// Read to the end before anything is saved: half a list would look like the rest was deleted.
async function readAll(
  connector: RecordConnector,
  userId: string | null,
  beforeRequest: () => Promise<void>,
): Promise<NewConnectorRecord[]> {
  const signal = AbortSignal.timeout(SYNC_MS);
  const read: SourceRecord[] = [];
  for await (const record of connector.records(signal, beforeRequest)) {
    if (read.length === MAX_RECORDS || signal.aborted) {
      throw new ConnectorError('unavailable');
    }
    read.push(record);
  }
  return latestFirst(read).map((record) => toRow(record, userId));
}

async function openConnector(
  db: Database,
  connectors: Connectors,
  due: DueConnection,
): Promise<RecordConnector | ConnectorProblem> {
  const { box } = connectors;
  const key = box.open(due, due);
  if (key === undefined) {
    return 'key_unreadable';
  }
  if (box.isOld(due)) {
    await resealKey(db, due, box.seal(key, due));
  }
  const renewed = (next: string) => resealKey(db, due, box.seal(next, due));
  return openOwn(db, connectors, due, { token: key, renewed });
}

async function syncOne(db: Database, connectors: Connectors, due: DueConnection, log: Log) {
  const about = { connectionId: due.id, provider: due.provider };
  const fail = async (problem: ConnectorProblem) => {
    await failSync(db, due, problem, RETRIED.has(problem));
    log({ level: 'warn', msg: 'connector sync failed', ...about, problem });
  };
  const connector = await openConnector(db, connectors, due);
  if (typeof connector === 'string') {
    await fail(connector);
    return 'failed';
  }
  // The app was read after the token. Changed in between, it must not be shown a token of the other.
  if (!(await isStillClaimed(db, due))) {
    log({ level: 'info', msg: DROPPED, ...about });
    return 'deferred';
  }
  try {
    const rows = await readAll(connector, due.userId, () =>
      requireOpenCompany(db, due.organisationId),
    );
    const saved = await saveSync(db, due, rows);
    const msg = saved ? 'connector synced' : DROPPED;
    log({ level: 'info', msg, ...about, records: rows.length });
    return saved ? 'worked' : 'deferred';
  } catch (err) {
    if (err instanceof CompanyClosedError) {
      return 'deferred';
    }
    if (!(err instanceof ConnectorError)) {
      log({ level: 'error', msg: 'connector broke', ...about, reason: reasonOf(err) });
    }
    await fail(err instanceof ConnectorError ? err.reason : 'unavailable');
    return 'failed';
  }
}

// Without a return address nobody can connect at all, which says nothing about the apps.
async function forgetLeftBehind(db: Database, { personal }: Connectors, log: Log): Promise<void> {
  if (!personal) {
    return;
  }
  const count = await removeLeftBehind(db, [...(personal.readyMade?.keys() ?? [])]);
  if (count > 0) {
    log({ level: 'info', msg: 'connectors of a removed ready-made app deleted', count });
  }
}

// Only clearing away, so the connections that are due do not wait for it. The next look tries again.
async function forgetLateSignIns(db: Database, log: Log): Promise<void> {
  try {
    await removeLateSignIns(db);
  } catch (err) {
    log({ level: 'error', msg: 'late sign-ins not removed', reason: reasonOf(err) });
  }
}

async function syncUntilNoneDue(
  db: Database,
  connectors: Connectors,
  log: Log,
  stopping?: AbortSignal,
) {
  const counts = { succeeded: 0, failed: 0 };
  try {
    while (!stopping?.aborted) {
      const due = await claimDueConnection(db);
      if (!due) {
        break;
      }
      const result = await syncOne(db, connectors, due, log);
      counts.succeeded += Number(result === 'worked');
      counts.failed += Number(result === 'failed');
    }
  } catch (err) {
    counts.failed += 1;
    log({ level: 'error', msg: 'connector sync could not run', reason: reasonOf(err) });
  }
  return counts;
}

/**
 * Removes what is no longer wanted, then syncs every connection that is due, a few side by side.
 * It ends when all of them have, also when one broke off: the next look must not add more.
 */
export async function syncDue(
  db: Database,
  connectors: Connectors,
  log: Log,
  atOnce = AT_ONCE,
  stopping?: AbortSignal,
) {
  await forgetEnded(db, connectors, log);
  await forgetLeftBehind(db, connectors, log);
  await forgetLateSignIns(db, log);
  const lanes = Array.from({ length: atOnce }, () =>
    syncUntilNoneDue(db, connectors, log, stopping),
  );
  const results = await Promise.all(lanes);
  return results.reduce(
    (all, lane) => ({
      succeeded: all.succeeded + lane.succeeded,
      failed: all.failed + lane.failed,
    }),
    { succeeded: 0, failed: 0 },
  );
}

/** Looks for due connections every minute. Any number of servers may run it at once. */
export function startConnectorSync(
  db: Database,
  connectors: Connectors,
  log: Log,
  everyMs = LOOK_EVERY_MS,
): () => void {
  const stopping = new AbortController();
  const work = async () => {
    try {
      return await syncDue(db, connectors, log, AT_ONCE, stopping.signal);
    } catch (err) {
      log({ level: 'error', msg: 'connector sync could not run', reason: reasonOf(err) });
      return { succeeded: 0, failed: 1 };
    }
  };
  const stop = jobSchedule({ db, name: 'connector-sync', log, everyMs, work, immediate: false });
  return () => {
    stopping.abort();
    return stop();
  };
}
