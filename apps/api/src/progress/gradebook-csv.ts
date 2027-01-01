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

function gradeWords(grade: CourseGradeResult): string | null {
  if (grade.status === 'graded') {
    return `${scorePercent(grade.score)}%`;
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

/** The gradebook as a CSV file. A lesson without a score is an empty cell. */
export function gradebookCsv({ enabled, lessons, people }: GradebookFile): string {
  const header = ['Name', ...columnNames(lessons), ...(enabled ? ['Course grade'] : [])];
  const rows = people.map(({ displayName, email, scores, grade }) => {
    const byLesson = new Map(scores.map((score) => [score.lessonId, score]));
    const cells = lessons.map(({ id }) => {
      const score = byLesson.get(id);
      return score ? scoreWords(score) : null;
    });
    return [displayName ?? email ?? NO_NAME, ...cells, ...(enabled ? [gradeWords(grade)] : [])];
  });
  return toCsv(header, rows);
}
