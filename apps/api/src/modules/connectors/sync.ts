import { ConnectorError, type RecordConnector, type SourceRecord } from '@open-lms/connectors';
import {
  claimDueConnection,
  CompanyClosedError,
  failSync,
  isStillClaimed,
  personPrincipal,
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
    return fail(connector);
  }
  // The app was read after the token. Changed in between, it must not be shown a token of the other.
  if (!(await isStillClaimed(db, due))) {
    return log({ level: 'info', msg: DROPPED, ...about });
  }
  try {
    const rows = await readAll(connector, due.userId, () =>
      requireOpenCompany(db, due.organisationId),
    );
    const saved = await saveSync(db, due, rows);
    const msg = saved ? 'connector synced' : DROPPED;
    log({ level: 'info', msg, ...about, records: rows.length });
  } catch (err) {
    if (err instanceof CompanyClosedError) {
      return;
    }
    if (!(err instanceof ConnectorError)) {
      log({ level: 'error', msg: 'connector broke', ...about, reason: reasonOf(err) });
    }
    await fail(err instanceof ConnectorError ? err.reason : 'unavailable');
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

async function syncUntilNoneDue(
  db: Database,
  connectors: Connectors,
  log: Log,
  stopping?: AbortSignal,
): Promise<void> {
  while (!stopping?.aborted) {
    const due = await claimDueConnection(db);
    if (!due) {
      return;
    }
    await syncOne(db, connectors, due, log);
  }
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
): Promise<void> {
  await forgetEnded(db, connectors, log);
  await forgetLeftBehind(db, connectors, log);
  const lanes = Array.from({ length: atOnce }, () =>
    syncUntilNoneDue(db, connectors, log, stopping),
  );
  const broken = (await Promise.allSettled(lanes)).find((lane) => lane.status === 'rejected');
  if (broken) {
    throw broken.reason;
  }
}

/** Looks for due connections every minute. Any number of servers may run it at once. */
export function startConnectorSync(
  db: Database,
  connectors: Connectors,
  log: Log,
  everyMs = LOOK_EVERY_MS,
): () => void {
  const stopping = new AbortController();
  let running = false;
  const look = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await syncDue(db, connectors, log, AT_ONCE, stopping.signal);
    } catch (err) {
      log({ level: 'error', msg: 'connector sync could not run', reason: reasonOf(err) });
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void look(), everyMs);
  timer.unref();
  return () => {
    clearInterval(timer);
    stopping.abort();
  };
}
