/**
 * What an embedded coach or roleplay says to the page around it. The names are those both
 * already send; see docs/architecture/context-launch.md. Everything in a message is outside
 * input, so only what is read here is ever used.
 */

export type PracticeKind = 'coach' | 'roleplay';

export type PracticeMessage =
  /** It listens now: it can be handed the packet. */
  | { type: 'ready' }
  /**
   * The session is over, and `scored` once its score has been worked out. The score itself is not
   * read: a learner could make it up here, so it comes signed, from the far end's own server.
   */
  | { type: 'finished'; scored: boolean }
  /** The session ended without the coach being able to close it properly. */
  | { type: 'broken' };

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const fieldsOf = (value: unknown): Fields => (isFields(value) ? value : {});

const READY: PracticeMessage = { type: 'ready' };
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const finished = (score?: unknown): PracticeMessage => ({
  type: 'finished',
  scored: isNumber(score),
});

type Reader = (data: Fields) => PracticeMessage | null;

// The skill report follows the end of the session, once it has been worked out.
function skillReport(data: Fields): PracticeMessage | null {
  const analytics = fieldsOf(data.analytics);
  return analytics.status === 'ready'
    ? finished(fieldsOf(analytics.skill_report).avg_skill_score)
    : null;
}

const COACH: Readonly<Record<string, Reader>> = {
  'coach:ready': () => READY,
  'coach:session-ended': ({ status }) => (status === 'error' ? { type: 'broken' } : finished()),
  'coach:assessments-skill-report': skillReport,
};

const ROLEPLAY: Readonly<Record<string, Reader>> = {
  // It says this when it can take the start message of the same name.
  SDK_CHAT_INITIALIZED: () => READY,
  'agent:ready': () => READY,
  'creatium:roleplay:evaluation_ready': ({ overallScore }) => finished(overallScore),
  'creatium:roleplay:completed': () => finished(),
  rubric_evaluation_results: (data) => finished(data.overall_score),
};

const READERS: Readonly<Record<PracticeKind, Readonly<Record<string, Reader>>>> = {
  coach: COACH,
  roleplay: ROLEPLAY,
};

/** Reads one message; null for any this page has no use for. */
export function readMessage(kind: PracticeKind, message: unknown): PracticeMessage | null {
  if (!isFields(message) || typeof message.type !== 'string') {
    return null;
  }
  const readers = READERS[kind];
  const read = Object.hasOwn(readers, message.type) ? readers[message.type] : undefined;
  return read?.(fieldsOf(message.data)) ?? null;
}

/**
 * The start message that hands over the packet. It names nobody: the packet has no name or
 * email either. A coach waits for it even without a packet; a roleplay starts by itself.
 */
export function startMessage(kind: PracticeKind, packet: string | null): object | null {
  if (kind === 'coach') {
    const data = packet === null ? {} : { metadata: { lms_packet: packet } };
    return { type: 'coach:init', data };
  }
  return packet === null
    ? null
    : {
        type: 'SDK_CHAT_INITIALIZED',
        data: { uiConfig: {}, userName: '', documentIds: [], lms_packet: packet },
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
