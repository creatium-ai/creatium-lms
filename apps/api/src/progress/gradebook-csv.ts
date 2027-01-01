import {
  levelOf,
  scorePercent,
  spreadsheetText,
  type CategoryGrade,
  type CourseGradeResult,
  type GradebookRow,
  type GradedLesson,
  type GradeRules,
} from '@open-lms/contracts';
import { toCsv } from '../http/csv.js';
import { NO_NAME, scoreWords } from './learners-csv.js';

interface GradebookFile extends GradeRules {
  enabled: boolean;
  lessons: readonly GradedLesson[];
  people: readonly GradebookRow[];
}
type Cell = string | null;

const NAME = 'Name';
const MARKED = 'Marked complete';
const ONLY_MARKED = 'No grade, marked complete';

const percent = (score: number | null, final: boolean): Cell =>
  score === null ? null : `${scorePercent(score)}%${final ? '' : ' so far'}`;

/** Of a category in which no score will come, that its lessons were marked. */
const totalWords = ({ score, final, marked }: CategoryGrade): Cell =>
  marked ? MARKED : percent(score, final);

function gradeWords(grade: CourseGradeResult): Cell {
  if (grade.status === 'graded') {
    return percent(grade.score, true);
  }
  if (grade.status === 'marked') {
    return ONLY_MARKED;
  }
  return grade.status === 'off' ? null : percent(grade.soFar, false);
}

/**
 * Reserve literal labels before numbering duplicates, including titles like "Quiz (2)". The `fixed`
 * names are of other columns, which keep them.
 */
function columnNames(titles: readonly string[], fixed: readonly string[]): string[] {
  const labels = titles.map((title) => ({ title, key: spreadsheetText(title) }));
  const taken = fixed.map((name) => spreadsheetText(name));
  const reserved = new Set([...taken, ...labels.map(({ key }) => key)]);
  const seen = new Map<string, number>(taken.map((name) => [name, 1]));
  return labels.map(({ title, key }) => {
    let count = (seen.get(key) ?? 0) + 1;
    while (count > 1 && reserved.has(`${key} (${count})`)) {
      count++;
    }
    seen.set(key, count);
    return count === 1 ? title : `${title} (${count})`;
  });
}

/** What comes after the lessons: the grade in each category, the course grade and its level. */
function gradeColumns({ enabled, categories = [], levels = [] }: GradebookFile) {
  if (!enabled) {
    return { names: [], cellsOf: () => [] };
  }
  const own = ['Course grade', ...(levels.length > 0 ? ['Level'] : [])];
  // Somebody named the categories too, so one can be called like another column.
  const named = columnNames(
    categories.map(({ name }) => name),
    [NAME, ...own],
  );
  const names = [...named, ...own];
  const cellsOf = (grade: CourseGradeResult): Cell[] => {
    const totals = grade.status === 'off' ? [] : (grade.categories ?? []);
    const level = grade.status === 'graded' ? levelOf(levels, grade.score) : undefined;
    return [
      ...categories.map(({ id }) => {
        const total = totals.find((one) => one.id === id);
        return total ? totalWords(total) : null;
      }),
      gradeWords(grade),
      ...(levels.length > 0 ? [level ?? null] : []),
    ];
  };
  return { names, cellsOf };
}

/** "Marked complete" for a lesson the grade leaves out for that, after a score that is not final. */
function lessonWords({ scores, markedComplete }: GradebookRow, lessonId: string): Cell {
  const score = scores.find((one) => one.lessonId === lessonId);
  const words = [score && scoreWords(score), markedComplete.includes(lessonId) && MARKED];
  return words.filter(Boolean).join(', ') || null;
}

/** The gradebook as a CSV file. A lesson without a score or a mark is an empty cell. */
export function gradebookCsv(file: GradebookFile): string {
  const { lessons, people } = file;
  const { names, cellsOf } = gradeColumns(file);
  const titles = columnNames(
    lessons.map(({ title }) => title),
    [NAME, ...names],
  );
  const header = [NAME, ...titles, ...names];
  const rows = people.map((person) => {
    const { displayName, email, grade } = person;
    const cells = lessons.map(({ id }) => lessonWords(person, id));
    return [displayName ?? email ?? NO_NAME, ...cells, ...cellsOf(grade)];
  });
  return toCsv(header, rows);
}
