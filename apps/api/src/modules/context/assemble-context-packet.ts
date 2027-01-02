import { type ItemKind, type RecentLesson } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { silentLog, type Log, type LogEntry } from '../../http/request-context.js';
import { getLearnerProfile } from '../profile/profile.service.js';
import { buildContextPacket, type ContextPacketResult } from './build-context-packet.js';
import { findGrantedSources } from './consent.queries.js';
import { installModeOf } from './install-mode.js';
import { recordsFor, type FetchRecords } from './launch-records.js';
import { recordFieldsOf, type ContextRecords, type RecordField } from './packet-rules.js';
import { findPolicy } from './policy.queries.js';

export interface AssembleInput {
  organisationId: string;
  userId: string;
  item: { id: string; kind: ItemKind };
  attemptId: string;
  resultUrl: string;
  locale?: string;
  recentLessons?: RecentLesson[];
  /** Asked only for the fields that the admin and the learner both allow. */
  fetchRecords?: FetchRecords;
  now: Date;
  /** Usually `contextInstallMode(process.env)`; unset or unknown is `internal-only`. */
  installMode?: string;
  /** Usually the route handler's `log`, so the line carries the request id and the caller. */
  log?: Log;
}

export type AssembledPacket = ContextPacketResult | { ok: false; reason: 'not-found' };

// Ids, counts and block names only: the packet itself holds names, skills and record titles.
function outcomeOf(item: AssembleInput['item'], result: AssembledPacket): LogEntry {
  if (!result.ok) {
    return { level: 'info', msg: 'context packet refused', itemId: item.id, reason: result.reason };
  }
  const { weakSkills, context } = result.packet;
  return {
    level: 'info',
    msg: 'context packet built',
    itemId: item.id,
    itemKind: item.kind,
    weakSkillCount: weakSkills.length,
    blocks: Object.keys(context ?? {}),
  };
}

/**
 * Reads the learner's profile, the item's policy and the learner's consents, all in one
 * organization, and builds the packet. Memory has its own switches at launch.
 */
export async function assembleContextPacket(
  db: Database,
  input: AssembleInput,
): Promise<AssembledPacket> {
  const { log = silentLog } = input;
  const result = await assemble(db, input, log);
  log(outcomeOf(input.item, result));
  return result;
}

// Records are an extra: when they cannot be read, the packet goes without them.
async function readRecords(
  { fetchRecords, item }: AssembleInput,
  fields: readonly RecordField[],
  log: Log,
): Promise<ContextRecords> {
  if (!fetchRecords || fields.length === 0) {
    return {};
  }
  try {
    return await recordsFor(fields, fetchRecords);
  } catch (err) {
    log({ level: 'error', msg: 'context records failed', itemId: item.id, error: reasonOf(err) });
    return {};
  }
}

async function assemble(db: Database, input: AssembleInput, log: Log): Promise<AssembledPacket> {
  const { organisationId, userId, installMode, item, attemptId, resultUrl, locale, now } = input;
  // Nothing about the learner is even read on an install that may send nothing.
  const mode = installModeOf(installMode);
  if (mode === 'internal-only') {
    return { ok: false, reason: 'internal-only' };
  }
  const profile = await getLearnerProfile(db, organisationId, userId);
  if (!profile) {
    return { ok: false, reason: 'not-found' };
  }
  const [policy, granted] = await Promise.all([
    findPolicy(db, { organisationId, itemId: item.id }),
    findGrantedSources(db, { organisationId, userId }),
  ]);
  const allowed = policy?.allowedFields ?? [];
  const consents = new Set(granted);
  const records = await readRecords(input, recordFieldsOf(new Set(allowed), consents), log);
  return buildContextPacket({
    item,
    attemptId,
    resultUrl,
    locale,
    now,
    profile,
    policy: allowed,
    consents,
    records,
    recentLessons: input.recentLessons,
    installMode: mode,
  });
}
