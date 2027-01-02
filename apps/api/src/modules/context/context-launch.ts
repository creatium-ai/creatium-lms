import { launchCourse, type Database, type LaunchRefusal } from '@open-lms/db';
import { type Log } from '../../http/request-context.js';
import { afterLearning, giveNextIn } from '../../next-courses/give.js';
import { findCoachContext, type CoachContext } from '../coach-memory/context.js';
import { type CoachOrigins } from '../coach-memory/origins.js';
import { assembleContextPacket } from './assemble-context-packet.js';
import { installModeOf } from './install-mode.js';
import { type LaunchKey } from './launch-keys.js';
import { ownRecordsOf } from './launch-records.js';
import { signLaunchPacket } from './launch-signing.js';
import { CONTEXT_KINDS, launchTargetOf, type LaunchTarget } from './launch-target.js';

/** What a context launch takes from the install's settings. */
export interface ContextLaunchSettings {
  key: LaunchKey;
  /** Usually `contextInstallMode(process.env)`; unset or unknown is `internal-only`. */
  installMode?: string;
  /** The coaches and roleplays that may know of earlier sessions. Without it, none does. */
  coachOrigins?: CoachOrigins;
}

export interface ContextLaunchRequest {
  organisationId: string;
  userId: string;
  courseId: string;
  now: Date;
  /** The route handler's `log`, so each line carries the request's id and the caller. */
  log: Log;
}

export type ContextLaunchRefusal = LaunchRefusal | 'internal-only';

/** `signedPacket` is null when no context could be built or signed: the item still opens. */
export type ContextLaunchResult =
  | {
      status: 'issued';
      launchId: string;
      launchUrl: string;
      signedPacket: string | null;
      /** What came before, for a coach of the install's own. */
      context?: string;
    }
  | { status: 'refused'; reason: ContextLaunchRefusal };

interface Started {
  /** New on every launch, and stored on the attempt: only the latest launch's result counts. */
  launchId: string;
  /** The enrolment's attempt row, which every launch of the course carries on with. */
  attemptId: string;
  target: LaunchTarget;
}

interface Signed {
  signedPacket: string | null;
  blocks: string[];
}

const UNSIGNED: Signed = { signedPacket: null, blocks: [] };

// What every line about one launch carries: ids only.
const idsOf = (request: ContextLaunchRequest, { launchId, attemptId }: Started) => ({
  launchId,
  attemptId,
  itemId: request.courseId,
  organisationId: request.organisationId,
});

// Where the course page reports the session's result: under the launch that started it.
const resultUrlOf = (key: LaunchKey, launchId: string): string =>
  `${key.issuer}/me/launches/${launchId}/result`;

async function signedContext(
  db: Database,
  settings: ContextLaunchSettings,
  request: ContextLaunchRequest,
  started: Started,
  { recentLessons }: CoachContext,
): Promise<Signed> {
  const { launchId, target } = started;
  const { organisationId, userId, courseId, now, log } = request;
  let step: 'build' | 'sign' = 'build';
  try {
    const built = await assembleContextPacket(db, {
      organisationId,
      userId,
      item: { id: courseId, kind: target.kind },
      // The packet's `attemptId`, and so its `jti`, is the launch's id: a verifier takes each once.
      attemptId: launchId,
      resultUrl: resultUrlOf(settings.key, launchId),
      now,
      installMode: settings.installMode,
      log,
      fetchRecords: ownRecordsOf(db, { organisationId, userId }),
      recentLessons,
    });
    if (!built.ok) {
      return UNSIGNED;
    }
    step = 'sign';
    const signedPacket = await signLaunchPacket(settings.key, {
      packet: built.packet,
      audience: target.audience,
      target: target.targetId,
      now,
    });
    return { signedPacket, blocks: Object.keys(built.packet.context ?? {}) };
  } catch (err) {
    // The item opens as it does with no LMS behind it. A message could quote the packet, so
    // only the kind of error is logged.
    const error = err instanceof Error ? err.name : 'unknown';
    log({ level: 'error', msg: 'launch context failed', ...idsOf(request, started), step, error });
    return UNSIGNED;
  }
}

// Memory is an extra: when it fails, the item opens as it does for someone new.
async function earlierContext(
  db: Database,
  { coachOrigins }: ContextLaunchSettings,
  request: ContextLaunchRequest,
  started: Started,
): Promise<CoachContext> {
  const { audience, kind } = started.target;
  if (!coachOrigins?.has(audience)) {
    return {};
  }
  try {
    return await findCoachContext(db, request, { courseId: request.courseId, kind });
  } catch (err) {
    const error = err instanceof Error ? err.name : 'unknown';
    request.log({ level: 'error', msg: 'coach memory failed', ...idsOf(request, started), error });
    return {};
  }
}

/**
 * Starts the learner's attempt at a coach or roleplay course and says what opens it: the launch
 * address, and the learner's context packet, signed for that item and for 15 minutes at most.
 */
export async function issueContextLaunch(
  db: Database,
  settings: ContextLaunchSettings,
  request: ContextLaunchRequest,
): Promise<ContextLaunchResult> {
  const { organisationId, userId, courseId, log } = request;
  const refuse = (reason: ContextLaunchRefusal): ContextLaunchResult => {
    log({ level: 'info', msg: 'launch refused', itemId: courseId, organisationId, reason });
    return { status: 'refused', reason };
  };
  // Hosted coaches and roleplays sit outside the network, so such an install opens none of them.
  if (installModeOf(settings.installMode) === 'internal-only') {
    return refuse('internal-only');
  }
  const kinds = CONTEXT_KINDS;
  const launched = await launchCourse(db, { organisationId, userId, courseId, kinds });
  if (launched.status !== 'launched') {
    return refuse(launched.status);
  }
  await afterLearning(log, launched.attempt.events, giveNextIn(db));
  const target = launchTargetOf(launched.course);
  if (!target) {
    throw new Error('a launched coach or roleplay course has no launch target');
  }
  const { launchId } = launched;
  const started = { launchId, attemptId: launched.attempt.id, target };
  const memory = await earlierContext(db, settings, request, started);
  const { signedPacket, blocks } = await signedContext(db, settings, request, started, memory);
  const { context } = memory;
  const about = { ...idsOf(request, started), itemKind: target.kind };
  log({ level: 'info', msg: 'launch issued', ...about, signed: signedPacket !== null, blocks });
  return { status: 'issued', launchId, launchUrl: target.launchUrl, signedPacket, context };
}
