import { type LaunchResult } from '@open-lms/db';
import { type LaunchKey } from './launch-keys.js';
import { signLaunchPacket } from './launch-signing.js';
import { type ResultSenders } from './result-senders.js';
import { resultUrlOf } from './result-url.js';

/** What lets scores come back from the install's own coaches, roleplays and assessments. */
export interface Scoring {
  key: LaunchKey;
  senders: ResultSenders;
}

type Launched = Extract<LaunchResult, { status: 'launched' }>;

const PACKET_LIFETIME_MS = 15 * 60 * 1000;
const PACKET_FIELD = 'lms_packet';

/** The id the far end knows the item by: the end of the path, as in `/assessment/<id>`. */
export function linkTargetOf(url: URL): string | undefined {
  return url.pathname.split('/').filter(Boolean).at(-1);
}

/** The learner and their work stay out of it: an assessment is told only which launch it is. */
const packetOf = (scoring: Scoring, { attempt, course, item, launchId }: Launched, now: Date) => ({
  version: 1 as const,
  item: { id: (item ?? course).id, kind: 'assessment' as const },
  attemptId: launchId,
  resultUrl: resultUrlOf(scoring.key, { attemptId: attempt.id, launchId }),
  learner: {},
  weakSkills: [],
  issuedAt: now.toISOString(),
  expiresAt: new Date(now.getTime() + PACKET_LIFETIME_MS).toISOString(),
});

/**
 * The address a link opens. One on a site that may send results gets the launch's signed packet in
 * its fragment, which browsers send to no server. Any other vendor's address is left as it is.
 */
export async function scoredLink(
  address: string,
  launched: Launched,
  scoring: Scoring | undefined,
  now = new Date(),
): Promise<string> {
  const url = new URL(address);
  const target = linkTargetOf(url);
  if (!scoring?.senders.has(url.origin) || target === undefined) {
    return address;
  }
  const packet = packetOf(scoring, launched, now);
  const signed = await signLaunchPacket(scoring.key, {
    packet,
    audience: url.origin,
    target,
    now,
  });
  url.hash = `${url.hash ? `${url.hash.slice(1)}&` : ''}${PACKET_FIELD}=${signed}`;
  return url.href;
}
