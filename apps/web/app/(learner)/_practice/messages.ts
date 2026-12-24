import type { PracticeSkill } from '@open-lms/contracts';
import { coachSkills, fieldsOf, isNumber, roleplaySkills, shareOf, type Fields } from './skills';

/**
 * What an embedded coach or roleplay says to the page around it. The names are those both
 * already send; see docs/architecture/context-launch.md. Everything in a message is outside
 * input, so only what is read here is ever used.
 */

export type PracticeKind = 'coach' | 'roleplay';

export type PracticeMessage =
  /** It listens now: it can be handed the packet. */
  | { type: 'ready' }
  /** The session is over. The score, from 0 to 1, may come with it, later, or never. */
  | { type: 'finished'; score?: number; skills?: PracticeSkill[] }
  /** The session ended without the coach being able to close it properly. */
  | { type: 'broken' };

/** A coach scores skills out of this; a rubric that does not name its top score uses the other. */
const COACH_TOP = 10;
const RUBRIC_TOP = 5;

const READY: PracticeMessage = { type: 'ready' };

function finished(score: unknown, top: unknown, skills: PracticeSkill[]): PracticeMessage {
  const share = shareOf(score, top);
  return {
    type: 'finished',
    ...(share !== undefined && { score: share }),
    ...(skills.length > 0 && { skills }),
  };
}

type Reader = (data: Fields, message: Fields) => PracticeMessage | null;

// The skill report follows the end of the session, once it has been worked out.
function skillReport(data: Fields): PracticeMessage | null {
  const analytics = fieldsOf(data.analytics);
  const report = fieldsOf(analytics.skill_report);
  return analytics.status === 'ready'
    ? finished(report.avg_skill_score, COACH_TOP, coachSkills(report, COACH_TOP))
    : null;
}

const COACH: Readonly<Record<string, Reader>> = {
  'coach:ready': () => READY,
  'coach:session-ended': ({ status }) =>
    status === 'error' ? { type: 'broken' } : { type: 'finished' },
  'coach:assessments-skill-report': skillReport,
};

function rubricResult(data: Fields, { maxScore }: Fields): PracticeMessage {
  const top = isNumber(maxScore) ? maxScore : RUBRIC_TOP;
  return finished(data.overall_score, top, roleplaySkills(data, top));
}

const ROLEPLAY: Readonly<Record<string, Reader>> = {
  // It says this when it can take the start message of the same name.
  SDK_CHAT_INITIALIZED: () => READY,
  'agent:ready': () => READY,
  'creatium:roleplay:evaluation_ready': (data) =>
    finished(data.overallScore, data.maxScore, roleplaySkills(data, data.maxScore)),
  // Its own score comes on no named scale, so only the end of the session is taken from it.
  'creatium:roleplay:completed': () => ({ type: 'finished' }),
  rubric_evaluation_results: rubricResult,
  evaluation_results: rubricResult,
};

const READERS: Readonly<Record<PracticeKind, Readonly<Record<string, Reader>>>> = {
  coach: COACH,
  roleplay: ROLEPLAY,
};

/** Reads one message; null for any this page has no use for. */
export function readMessage(kind: PracticeKind, message: unknown): PracticeMessage | null {
  const fields = fieldsOf(message);
  if (typeof fields.type !== 'string') {
    return null;
  }
  const readers = READERS[kind];
  const read = Object.hasOwn(readers, fields.type) ? readers[fields.type] : undefined;
  return read?.(fieldsOf(fields.data), fields) ?? null;
}

/**
 * The start message that hands over the packet. It names nobody: the packet has no name or
 * email either. A coach waits for it even without a packet; a roleplay starts by itself.
 * `context` is what the LMS remembers of earlier sessions, as text.
 */
export function startMessage(
  kind: PracticeKind,
  packet: string | null,
  context?: string,
): object | null {
  const earlier = context === undefined ? {} : { context };
  if (kind === 'coach') {
    const data = packet === null ? {} : { metadata: { lms_packet: packet } };
    return { type: 'coach:init', data: { ...earlier, ...data } };
  }
  if (packet === null && context === undefined) {
    return null;
  }
  const signed = packet === null ? {} : { lms_packet: packet };
  return {
    type: 'SDK_CHAT_INITIALIZED',
    data: { uiConfig: {}, userName: '', documentIds: [], ...signed, ...earlier },
  };
}

/** The other site's origin, or null when the address must not be framed here. */
export function frameOrigin(launchUrl: string, ownOrigin: string): string | null {
  if (!URL.canParse(launchUrl)) {
    return null;
  }
  const { protocol, origin } = new URL(launchUrl);
  const isWeb = protocol === 'https:' || protocol === 'http:';
  // A page of this very site would run with the learner's own sign-in.
  return isWeb && origin !== ownOrigin ? origin : null;
}
