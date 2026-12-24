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

/**
 * What a link opens on its site: all that follows the origin, as in `/take?id=7`. Two assessments
 * may differ in any part of it, and a result of one must not count for the other.
 */
export const linkTargetOf = (url: URL): string => `${url.pathname}${url.search}${url.hash}`;

/** Whether the launch opens a link on a site that may send its score. */
export const isScoredLink = (
  { course, item }: Pick<Launched, 'course' | 'item'>,
  scoring: Scoring | undefined,
): boolean => {
  const { kind, contentUrl } = item ?? course;
  return kind === 'link' && !!contentUrl && !!scoring?.senders.has(new URL(contentUrl).origin);
};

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
  if (!scoring || !isScoredLink(launched, scoring)) {
    return address;
  }
  const packet = packetOf(scoring, launched, now);
  const signed = await signLaunchPacket(scoring.key, {
    packet,
    audience: url.origin,
    target: linkTargetOf(url),
    now,
  });
  url.hash = `${url.hash ? `${url.hash.slice(1)}&` : ''}${PACKET_FIELD}=${signed}`;
  return url.href;
}
