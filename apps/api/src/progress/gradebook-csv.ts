import {
  scorePercent,
  type CourseGradeResult,
  type GradebookRow,
  type GradedLesson,
} from '@open-lms/contracts';
import { toCsv } from '../http/csv.js';
import { NO_NAME, scoreWords } from './learners-csv.js';

interface GradebookFile {
  enabled: boolean;
  lessons: readonly GradedLesson[];
  people: readonly GradebookRow[];
}

const MARKED = 'Marked complete';
const ONLY_MARKED = 'No grade, marked complete';

function gradeWords(grade: CourseGradeResult): string | null {
  if (grade.status === 'graded') {
    return `${scorePercent(grade.score)}%`;
  }
  if (grade.status === 'marked') {
    return ONLY_MARKED;
  }
  return grade.status === 'off' || grade.soFar === null
    ? null
    : `${scorePercent(grade.soFar)}% so far`;
}

/** Two lessons can have one name, and a column has to be told from another. */
function columnNames(lessons: readonly GradedLesson[]): string[] {
  const seen = new Map<string, number>();
  return lessons.map(({ title }) => {
    const count = (seen.get(title) ?? 0) + 1;
    seen.set(title, count);
    return count === 1 ? title : `${title} (${count})`;
  });
}

/** "Marked complete" for a lesson the grade leaves out for that, after a score that is not final. */
function lessonWords({ scores, markedComplete }: GradebookRow, lessonId: string): string | null {
  const score = scores.find((one) => one.lessonId === lessonId);
  const words = [score && scoreWords(score), markedComplete.includes(lessonId) && MARKED];
  return words.filter(Boolean).join(', ') || null;
}

/** The gradebook as a CSV file. A lesson without a score or a mark is an empty cell. */
export function gradebookCsv({ enabled, lessons, people }: GradebookFile): string {
  const header = ['Name', ...columnNames(lessons), ...(enabled ? ['Course grade'] : [])];
  const rows = people.map((person) => {
    const { displayName, email, grade } = person;
    const cells = lessons.map(({ id }) => lessonWords(person, id));
    return [displayName ?? email ?? NO_NAME, ...cells, ...(enabled ? [gradeWords(grade)] : [])];
  });
  return toCsv(header, rows);
}
