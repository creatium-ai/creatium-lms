import { type ContextPacket } from '@open-lms/contracts';

// What our coaches and roleplays accept: see "Verifier rules" in docs/architecture/context-launch.md.
// Anything over one of these makes them refuse the whole packet.
export const LONGEST_LINK = 2048;
const LONGEST_LIST = 100;
export const MOST_CONTEXT_BYTES = 4096;
// A coach reads the first five of a list, so what comes after them is the first to go.
const READ_OF_A_LIST = 5;

type Records = NonNullable<ContextPacket['context']>;
type Shorten = (packet: ContextPacket) => ContextPacket | undefined;

/** What the verifier keeps, including whole recent lessons but no ids or links. */
export function contextBytes({
  learner,
  weakSkills,
  context,
  locale,
  recentLessons,
}: ContextPacket): number {
  const skills = weakSkills.map(({ name, level, target }) => ({ name, level, target }));
  const records = Object.entries(context ?? {}).map(([field, list]) => [
    field,
    list.map(({ title }) => ({ title })),
  ]);
  const kept = {
    ...learner,
    weakSkills: skills,
    ...Object.fromEntries(records),
    locale,
    recentLessons,
  };
  return Buffer.byteLength(JSON.stringify(kept), 'utf8');
}

const skillsDownTo =
  (few: number): Shorten =>
  (packet) =>
    packet.weakSkills.length > few
      ? { ...packet, weakSkills: packet.weakSkills.slice(0, -1) }
      : undefined;

const teamsDownTo =
  (few: number): Shorten =>
  (packet) => {
    const { teams = [], ...learner } = packet.learner;
    if (teams.length <= few) {
      return undefined;
    }
    const left = teams.slice(0, -1);
    return { ...packet, learner: { ...learner, ...(left.length > 0 ? { teams: left } : {}) } };
  };

/** Drops the oldest record of the longest list. */
const oneRecordLess: Shorten = ({ context = {}, ...packet }) => {
  const lists = Object.entries(context) as [keyof Records, Records[keyof Records] & object][];
  const [longest] = [...lists].sort(([, a], [, b]) => b.length - a.length);
  if (!longest) {
    return undefined;
  }
  const [field, list] = longest;
  const { [field]: _, ...others } = context;
  const left = list.length > 1 ? { ...others, [field]: list.slice(0, -1) } : others;
  return Object.keys(left).length > 0 ? { ...packet, context: left } : packet;
};

const oneLessonLess: Shorten = ({ recentLessons, ...packet }) => {
  if (!recentLessons?.length) {
    return undefined;
  }
  return recentLessons.length === 1
    ? packet
    : { ...packet, recentLessons: recentLessons.slice(0, -1) };
};

const STEPS: readonly Shorten[] = [
  oneLessonLess,
  skillsDownTo(READ_OF_A_LIST),
  teamsDownTo(READ_OF_A_LIST),
  oneRecordLess,
  teamsDownTo(0),
  skillsDownTo(0),
];

/** The packet with no more in it than a coach accepts. The least useful is left out first. */
export function fitForCoach(packet: ContextPacket): ContextPacket {
  const { learner } = packet;
  let fitting: ContextPacket = {
    ...packet,
    learner: { ...learner, ...(learner.teams && { teams: learner.teams.slice(0, LONGEST_LIST) }) },
    weakSkills: packet.weakSkills.slice(0, LONGEST_LIST),
  };
  for (const shorten of STEPS) {
    while (contextBytes(fitting) > MOST_CONTEXT_BYTES) {
      const less = shorten(fitting);
      if (!less) {
        break;
      }
      fitting = less;
    }
  }
  return fitting;
}
