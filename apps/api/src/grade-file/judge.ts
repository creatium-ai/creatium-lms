import {
  canBeSeen,
  MAX_SCORE,
  MarkReason,
  type GradeFileOutcome,
  type GradeFileReason,
} from '@open-lms/contracts';
import { sameText, type LessonPlace, type PersonHere } from '@open-lms/db';
import { type GradeLine } from './lines.js';

interface LessonName {
  id: string;
  title: string;
}

/** A line, and who and what it is about as far as that was found. */
export interface Judged {
  line: GradeLine;
  /** Somebody in the gradebook. */
  person?: PersonHere;
  enrolmentId?: string;
  lesson?: LessonName;
  outcome: GradeFileOutcome;
  reason?: GradeFileReason;
  otherLine?: number;
  /** What is saved. Left out for a line that is refused. */
  correction?: { place: LessonPlace; score: number; reason: string };
}

/** What the lines are held against. */
export interface Known {
  /** Who sends the file. */
  actorId: string | null;
  lessons: readonly LessonName[];
  /** By the email in small letters. */
  people: ReadonlyMap<string, { person: PersonHere; enrolmentId: string }>;
  placeOf: (enrolmentId: string, lessonId: string) => LessonPlace | undefined;
}

/** As people write it: `85`, `85%`, and `85.0` from a spreadsheet. */
const SCORE = /^(\d{1,3})(?:[.,]0+)?\s*%?$/;
function scoreOf(typed: string): number | null {
  const [, whole] = SCORE.exec(typed) ?? [];
  return whole !== undefined && Number(whole) <= MAX_SCORE ? Number(whole) : null;
}

/** As the gradebook keeps it, in one line. */
function reasonOf(typed: string): string | null {
  const read = MarkReason.safeParse(typed.replace(/\s+/g, ' '));
  return read.success && canBeSeen(read.data) ? read.data : null;
}

type Found = Pick<Judged, 'person' | 'enrolmentId' | 'lesson'>;
const findAll = (
  { typed }: GradeLine,
  { people, lessons }: Known,
): Found & { titled: LessonName[] } => {
  const titled = lessons.filter(({ title }) => sameText(title) === sameText(typed.lesson));
  const lesson = titled.length === 1 ? titled[0] : undefined;
  return { ...people.get(typed.email.toLowerCase()), lesson, titled };
};

/** Why nobody can say whose score it is, or why it is not theirs to correct. */
function whoOrWhat(
  line: GradeLine,
  found: ReturnType<typeof findAll>,
  { actorId }: Known,
): GradeFileReason | undefined {
  if (line.extra) {
    return 'extra_cells';
  }
  if (!found.person) {
    return 'unknown_person';
  }
  if (found.person.id === actorId) {
    return 'own';
  }
  if (!found.lesson) {
    return found.titled.length > 1 ? 'ambiguous_lesson' : 'unknown_lesson';
  }
  return undefined;
}

/** What a line asks for, or what is wrong with it. */
function askedOf({ typed }: GradeLine): { score: number; reason: string } | GradeFileReason {
  const score = scoreOf(typed.score);
  const reason = reasonOf(typed.reason);
  if (score === null) {
    return 'bad_score';
  }
  return reason === null ? 'bad_reason' : { score, reason };
}

const placeIn = ({ enrolmentId, lesson }: Found, { placeOf }: Known): LessonPlace | undefined =>
  enrolmentId && lesson ? placeOf(enrolmentId, lesson.id) : undefined;

/** One line by itself. The first thing that is wrong with it is enough to say. */
function judge(line: GradeLine, known: Known): Judged {
  const { titled, ...found } = findAll(line, known);
  const refused = (reason: GradeFileReason): Judged => ({
    line,
    ...found,
    outcome: 'refused',
    reason,
  });
  const asked = whoOrWhat(line, { titled, ...found }, known) ?? askedOf(line);
  if (typeof asked === 'string') {
    return refused(asked);
  }
  const place = placeIn(found, known);
  if (!place || place.notYet !== null) {
    return refused(place?.notYet ?? 'not_started');
  }
  const outcome = place.corrected === asked.score ? 'existing' : 'new';
  return { line, ...found, outcome, correction: { place, ...asked } };
}

/** What becomes of each line. The first good line for a person and a lesson is the one that counts. */
export function judgeAll(lines: readonly GradeLine[], known: Known): Judged[] {
  const seen = new Map<string, number>();
  return lines.map((line): Judged => {
    const { correction, ...judged } = judge(line, known);
    if (!correction) {
      return judged;
    }
    const before = seen.get(correction.place.attemptId);
    if (before !== undefined) {
      return { ...judged, outcome: 'refused', reason: 'duplicate', otherLine: before };
    }
    seen.set(correction.place.attemptId, line.line);
    return { ...judged, correction };
  });
}
