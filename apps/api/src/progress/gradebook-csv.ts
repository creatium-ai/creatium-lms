import {
  scorePercent,
  spreadsheetText,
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

/** Reserve literal labels before numbering duplicates, including titles like "Quiz (2)". */
function columnNames(titles: readonly string[], fixed: readonly string[]): string[] {
  const labels = titles.map((title) => ({ title, key: spreadsheetText(title) }));
  const reserved = new Set([...fixed, ...labels.map(({ key }) => key)]);
  const seen = new Map<string, number>(fixed.map((name) => [name, 1]));
  return labels.map(({ title, key }) => {
    let count = (seen.get(key) ?? 0) + 1;
    while (count > 1 && reserved.has(`${key} (${count})`)) {
      count++;
    }
    seen.set(key, count);
    return count === 1 ? title : `${title} (${count})`;
  });
}

/** The gradebook as a CSV file. A lesson without a score is an empty cell. */
export function gradebookCsv({ enabled, lessons, people }: GradebookFile): string {
  const totals = enabled ? ['Course grade'] : [];
  const names = columnNames(
    lessons.map(({ title }) => title),
    ['Name', ...totals],
  );
  const header = ['Name', ...names, ...totals];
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
