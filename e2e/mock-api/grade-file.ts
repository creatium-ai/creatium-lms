// Correcting scores from a CSV file, as the real API does it (apps/api/src/grade-file), for as much
// as a test's file needs.
import { createHash } from 'node:crypto';
import {
  IMPORT_CHANGED_SINCE,
  type GradeFileCheckResponse,
  type GradeFileReason,
  type GradeFileRow,
  type LessonGrade,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { correctLessonGrade, LESSONS, lessonGradeOf } from './grades.ts';
import { cellsOf } from './people-import.ts';

const COLUMNS = ['email', 'lesson', 'score', 'reason'] as const;
const WHOLE_SCORE = /^\d{1,3}$/;

export interface GradeCall {
  token: string;
  courseId: string;
  rows: readonly Enrolled[];
  text: string;
}
interface Judged {
  row: GradeFileRow;
  userId?: string;
  lessonId?: string;
  grade?: LessonGrade;
}

const linesOf = (text: string): { line: number; typed: GradeFileRow['typed'] }[] | null => {
  const [first = '', ...rest] = text.replace(/^\uFEFF/, '').split(/\r\n|\n/);
  const names = cellsOf(first, ',').map((name) => name.toLowerCase());
  if (!COLUMNS.every((column) => names.includes(column))) {
    return null;
  }
  return rest.flatMap((whole, at) => {
    const cells = cellsOf(whole, ',');
    const cell = (name: string): string => cells[names.indexOf(name)] ?? '';
    const [email, lesson, score, reason] = COLUMNS.map(cell);
    return whole.trim() === '' ? [] : [{ line: at + 2, typed: { email, lesson, score, reason } }];
  });
};

/** Why a line cannot be used, when that is so. */
function wrongWith(
  { score, reason }: GradeFileRow['typed'],
  found: Omit<Judged, 'row'>,
): GradeFileReason | undefined {
  const { userId, lessonId, grade } = found;
  const checks: [boolean, GradeFileReason][] = [
    [!userId, 'unknown_person'],
    [!lessonId, 'unknown_lesson'],
    [!WHOLE_SCORE.test(score) || Number(score) > 100, 'bad_score'],
    [reason === '', 'bad_reason'],
    [!grade?.reported && !grade?.corrections.length, 'not_started'],
  ];
  return checks.find(([isWrong]) => isWrong)?.[1];
}

function weigh({ text, ...call }: GradeCall): Judged[] | null {
  const lines = linesOf(text);
  return (
    lines &&
    lines.map(({ line, typed }) => {
      const person = call.rows.find(({ email }) => email === typed.email.toLowerCase());
      const lesson = LESSONS.find(
        ({ title }) => title.toLowerCase() === typed.lesson.toLowerCase(),
      );
      const [userId, lessonId] = [person?.userId, lesson?.id];
      const grade = userId && lessonId ? lessonGradeOf({ ...call, userId, lessonId }) : undefined;
      const reason = wrongWith(typed, { userId, lessonId, grade });
      const last = grade?.corrections[0]?.score ?? null;
      const isThere = last === Number(typed.score);
      const row: GradeFileRow = {
        ...{ line, typed, lessonTitle: lesson?.title ?? null },
        person: person ? { email: typed.email, displayName: person.displayName } : null,
        now: last === null ? (grade?.reported?.scaled ?? null) : last / 100,
        score: reason ? null : Number(typed.score),
        outcome: reason ? 'refused' : isThere ? 'existing' : 'new',
        ...(reason && { reason }),
      };
      return { row, userId, lessonId, grade };
    })
  );
}

function checkOf(call: GradeCall, judged: readonly Judged[]): GradeFileCheckResponse {
  const rows = judged.map(({ row }) => row);
  const howMany = (outcome: GradeFileRow['outcome']): number =>
    rows.filter((row) => row.outcome === outcome).length;
  const counts = {
    new: howMany('new'),
    existing: howMany('existing'),
    refused: howMany('refused'),
  };
  const seen = createHash('sha256').update(call.text).digest('hex').repeat(2);
  return { encoding: 'utf-8', ignoredColumns: [], counts, rows, ...(counts.new > 0 && { seen }) };
}

const badFile = (): Answer =>
  failure('validation_failed', [{ path: 'file.columns', message: 'mock' }]);

export function checkGradeFile(call: GradeCall): Answer {
  const judged = weigh(call);
  return judged ? { status: 200, body: checkOf(call, judged) } : badFile();
}

export function saveGradeFile(call: GradeCall, seen: string | null): Answer {
  const judged = weigh(call);
  if (!judged) {
    return badFile();
  }
  const check = checkOf(call, judged);
  if (check.seen && check.seen !== seen) {
    return failure('conflict', [{ path: IMPORT_CHANGED_SINCE, message: 'mock' }]);
  }
  for (const { row, userId = '', lessonId = '', grade } of judged) {
    if (row.outcome === 'new') {
      const { score, typed } = row;
      const body = { score, reason: typed.reason, seen: grade?.corrections.length ?? 0 };
      correctLessonGrade({ ...call, userId, lessonId }, body);
    }
  }
  const { new: corrected, existing, refused: leftOut } = check.counts;
  return { status: 200, body: { corrected, existing, leftOut } };
}
