import { storedDetails, type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';
import { nameParties } from './parties.js';
import { matchingRows, pageRows } from './query.js';
import { readInTime } from './time-limit.js';
import { type AuditFilter, type AuditOutcome, type AuditPage } from './types.js';
import { partiesIn, withinOf } from './within.js';

export * from './types.js';

/** How long each statement of a page may take before the search is refused as too broad. */
export const AUDIT_SEARCH_TIMEOUT_MS = 3000;
/** And counting them all, before the page is shown without the count. */
export const AUDIT_COUNT_TIMEOUT_MS = 1000;

/** The organisation's name is what these changed, so the record does not show one. */
const NAMELESS = new Set(['organisation.setup_completed', 'organisation.renamed']);

async function readPage(
  tx: Transaction,
  organisationId: string,
  filter: AuditFilter,
): Promise<AuditPage> {
  const rows = await pageRows(tx, organisationId, filter);
  const shown = rows.slice(0, filter.limit).map((row) => {
    const details = storedDetails(row.action, row.details);
    return { ...row, details, within: withinOf(details) };
  });
  const parties = shown.flatMap((row) => partiesIn(row, row.within));
  const partyOf = await nameParties(tx, organisationId, parties);
  const events = shown.map(({ within, ...row }) => ({
    id: row.id,
    at: row.at,
    ...(row.via !== null && { via: row.via }),
    action: row.action,
    actor: row.actorId === null ? null : partyOf(row.actorType, row.actorId),
    subject: NAMELESS.has(row.action)
      ? { ...partyOf(row.targetType, row.targetId), name: null }
      : partyOf(row.targetType, row.targetId),
    ...(within && { within: partyOf(within.type, within.id) }),
    details: row.details,
    requestId: row.requestId,
  }));
  const last = shown.at(-1);
  const next = rows.length > filter.limit && last ? { at: last.at, id: last.id } : null;
  return { events, next };
}

/**
 * One page of an organisation's audit log, newest first. Refused when it takes longer than the
 * timeout: two filters can each match millions of rows and together only a few.
 */
export async function listAuditEvents(
  db: Database,
  organisationId: string,
  filter: AuditFilter,
  options: { timeoutMs?: number } = {},
): Promise<AuditOutcome> {
  const timeoutMs = options.timeoutMs ?? AUDIT_SEARCH_TIMEOUT_MS;
  const read = await readInTime(db, timeoutMs, (tx) => readPage(tx, organisationId, filter));
  return read === 'too_slow' ? { refused: 'too_broad' } : { page: read.found };
}

/**
 * How many records all the pages of this filter hold together. Undefined when counting takes
 * longer than the timeout: a list is still of use without it.
 */
export async function countAuditEvents(
  db: Database,
  organisationId: string,
  filter: AuditFilter,
  options: { timeoutMs?: number } = {},
): Promise<number | undefined> {
  const timeoutMs = options.timeoutMs ?? AUDIT_COUNT_TIMEOUT_MS;
  const read = await readInTime(db, timeoutMs, (tx) => matchingRows(tx, organisationId, filter));
  return read === 'too_slow' ? undefined : read.found;
}
