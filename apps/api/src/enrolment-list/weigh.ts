import {
  type EnrolmentListCheckResponse,
  type EnrolmentListNote,
  type EnrolmentListOutcome,
  type EnrolmentListReason,
} from '@open-lms/contracts';
import {
  handCourses,
  type CourseName,
  type Database,
  type HandCourse,
  type PersonAndCourse,
  type PersonHere,
} from '@open-lms/db';
import { type Judged } from '../assign-file/judge.js';
import { weighLines } from '../assign-file/weigh.js';
import { type ListFile, type ListLine } from './line.js';

/** A line of the list, and what becomes of it. */
export interface Weighed {
  line: ListLine;
  person?: PersonHere;
  course?: CourseName;
  outcome: EnrolmentListOutcome;
  reason?: EnrolmentListReason;
  otherLine?: number;
  /** The last time the course was taken from them, when it is not theirs by hand. */
  lastRemoval: string | null;
  notes: EnrolmentListNote[];
}

const keyOf = ({ userId, courseId }: PersonAndCourse): string => `${userId} ${courseId}`;

const pairOf = ({ person, course }: Pick<Judged, 'person' | 'course'>): PersonAndCourse[] =>
  person && course ? [{ userId: person.id, courseId: course.id }] : [];

interface ToRemove {
  line: ListLine;
  judged: Judged;
  hand: HandCourse | undefined;
}

/** What a line that removes does, by what the same line would find if it added. */
function removal({ line, judged, hand }: ToRemove): Weighed {
  const { person, course } = judged;
  const found = { line, person, course, lastRemoval: null, notes: [] };
  switch (judged.outcome) {
    case 'refused':
      return { ...judged, line };
    case 'new':
    case 'returns':
      return { ...found, outcome: 'gone' };
    case 'also':
      return { ...found, outcome: 'held' };
    case 'existing':
      return hand?.byList
        ? { ...found, outcome: 'removes', notes: hand.keptBy ? ['rule_keeps'] : [] }
        : { ...found, outcome: 'stays' };
  }
}

const unread = (line: ListLine, reason: EnrolmentListReason): Weighed => ({
  ...{ line, outcome: 'refused', reason, lastRemoval: null, notes: [] },
});

/** Holds every line of the list against the company as it is now. Changes nothing. */
export async function weighList(
  db: Database,
  organisationId: string,
  { lines, separator }: Pick<ListFile, 'lines' | 'separator'>,
): Promise<Weighed[]> {
  const usable = lines.filter(({ reason }) => reason === undefined);
  const judged = await weighLines(db, organisationId, {
    separator,
    lines: usable.map((line) => ({ ...line, typed: { ...line.typed, due: '', ends: '' } })),
  });
  const asked = judged.filter(
    ({ outcome }, at) => outcome === 'existing' && usable[at].change === 'remove',
  );
  const hands = new Map(
    (await handCourses(db, organisationId, asked.flatMap(pairOf))).map((one) => [keyOf(one), one]),
  );
  const weighed = new Map(
    judged.map((one, at) => {
      const line = usable[at];
      const hand = pairOf(one).map((pair) => hands.get(keyOf(pair)))[0];
      const said: Weighed =
        line.change === 'add' ? { ...one, line } : removal({ line, judged: one, hand });
      return [line, said] as const;
    }),
  );
  return lines.map((line) => weighed.get(line) ?? unread(line, line.reason ?? 'bad_change'));
}

export function countsOf(weighed: readonly Weighed[]): EnrolmentListCheckResponse['counts'] {
  const counts: EnrolmentListCheckResponse['counts'] = {
    ...{ new: 0, returns: 0, also: 0, existing: 0, refused: 0 },
    ...{ removes: 0, stays: 0, held: 0, gone: 0 },
  };
  for (const { outcome } of weighed) {
    counts[outcome] += 1;
  }
  return counts;
}
