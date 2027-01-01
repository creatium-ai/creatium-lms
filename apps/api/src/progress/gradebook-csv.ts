import {
  levelOf,
  scorePercent,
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

const percent = (score: number | null, final: boolean): Cell =>
  score === null ? null : `${scorePercent(score)}%${final ? '' : ' so far'}`;

function gradeWords(grade: CourseGradeResult): Cell {
  if (grade.status === 'graded') {
    return percent(grade.score, true);
  }
  return grade.status === 'off' ? null : percent(grade.soFar, false);
}

/** Two columns can have one name, and one has to be told from another. */
function columnNames(titles: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return titles.map((title) => {
    const count = (seen.get(title) ?? 0) + 1;
    seen.set(title, count);
    return count === 1 ? title : `${title} (${count})`;
  });
}

/** What comes after the lessons: the grade in each category, the course grade and its level. */
function gradeColumns({ enabled, categories = [], levels = [] }: GradebookFile) {
  if (!enabled) {
    return { names: [], cellsOf: () => [] };
  }
  const names = [
    ...categories.map(({ name }) => name),
    'Course grade',
    ...(levels.length > 0 ? ['Level'] : []),
  ];
  const cellsOf = (grade: CourseGradeResult): Cell[] => {
    const totals = grade.status === 'off' ? [] : (grade.categories ?? []);
    const level = grade.status === 'graded' ? levelOf(levels, grade.score) : undefined;
    return [
      ...categories.map(({ id }) => {
        const total = totals.find((one) => one.id === id);
        return total ? percent(total.score, total.final) : null;
      }),
      gradeWords(grade),
      ...(levels.length > 0 ? [level ?? null] : []),
    ];
  };
  return { names, cellsOf };
}

/** The gradebook as a CSV file. A lesson without a score is an empty cell. */
export function gradebookCsv(file: GradebookFile): string {
  const { lessons, people } = file;
  const { names, cellsOf } = gradeColumns(file);
  const header = columnNames(['Name', ...lessons.map(({ title }) => title), ...names]);
  const rows = people.map(({ displayName, email, scores, grade }) => {
    const byLesson = new Map(scores.map((score) => [score.lessonId, score]));
    const cells = lessons.map(({ id }) => {
      const score = byLesson.get(id);
      return score ? scoreWords(score) : null;
    });
    return [displayName ?? email ?? NO_NAME, ...cells, ...cellsOf(grade)];
  });
  return toCsv(header, rows);
}
