import { type SpreadsheetColumn, type SpreadsheetFault } from '@open-lms/contracts';
import { type LessonLine } from './lines.js';

/** Some text of the file, and the line it is from. */
interface Cell {
  text: string;
  line: number;
}

export interface GroupedModule {
  title: Cell;
  lessons: LessonLine[];
}

/** The lines of one course. Nothing has been held against the rules for a course yet. */
export interface GroupedCourse {
  title: Cell;
  description: Cell | undefined;
  category: Cell | undefined;
  modules: GroupedModule[];
}

export interface Grouped {
  courses: GroupedCourse[];
  faults: SpreadsheetFault[];
}

/** As the editor names the first module of a course. */
const FIRST_MODULE = 'Module 1';

// Letter case and the number of spaces tell no two titles apart: people do not see them either.
const sameText = (text: string): string => text.normalize('NFC').replace(/\s+/g, ' ').toLowerCase();

const cellOf = ({ line, cells }: LessonLine, column: SpreadsheetColumn): Cell => ({
  text: cells[column],
  line,
});

/** The lines that say the same in a column, by what the first of them says, in its order. */
function groupBy(lines: readonly LessonLine[], column: SpreadsheetColumn) {
  const groups = new Map<string, LessonLine[]>();
  for (const line of lines) {
    const key = sameText(line.cells[column]);
    const group = groups.get(key);
    if (group) {
      group.push(line);
    } else {
      groups.set(key, [line]);
    }
  }
  return [...groups.values()].map((group) => ({ title: cellOf(group[0], column), lines: group }));
}

/** What the first line that fills it in says, and every later line that says something else. */
function saidOnce(lines: readonly LessonLine[], column: 'description' | 'category') {
  const [first, ...later] = lines
    .map((line) => cellOf(line, column))
    .filter(({ text }) => text !== '') as [Cell | undefined, ...Cell[]];
  const faults = later
    .filter(({ text }) => sameText(text) !== sameText(first?.text ?? ''))
    .map(({ line }) => ({ line, column, reason: 'differs' as const, otherLine: first?.line }));
  return { said: first, faults };
}

function modulesOf(lines: readonly LessonLine[]) {
  const unnamed = lines.find(({ cells }) => cells.module === '');
  const modules = groupBy(lines, 'module').map(({ title, lines: lessons }) => ({
    title: { ...title, text: title.text || FIRST_MODULE },
    lessons,
  }));
  // One fault for the course: what to do is the same for every line of it.
  const faults: SpreadsheetFault[] =
    unnamed && modules.length > 1
      ? [{ line: unnamed.line, column: 'module', reason: 'module_on_some_lines' }]
      : [];
  return { modules, faults };
}

function courseOf({ title, lines }: { title: Cell; lines: LessonLine[] }) {
  const description = saidOnce(lines, 'description');
  const category = saidOnce(lines, 'category');
  const { modules, faults } = modulesOf(lines);
  return {
    course: { title, description: description.said, category: category.said, modules },
    faults: [...description.faults, ...category.faults, ...faults],
  };
}

/** A line that cannot be put with a course, and why. */
function unplaced({ line, cells, extra }: LessonLine): SpreadsheetFault[] {
  if (extra) {
    return [{ line, column: null, reason: 'extra_cells' }];
  }
  return cells.course === '' ? [{ line, column: 'course', reason: 'missing' }] : [];
}

/**
 * Lines with the same title are one course, also when others are between them. Everything is in
 * the order in which the file first names it.
 */
export function groupLines(lines: readonly LessonLine[]): Grouped {
  const placed = lines.filter((line) => unplaced(line).length === 0);
  const grouped = groupBy(placed, 'course').map(courseOf);
  return {
    courses: grouped.map(({ course }) => course),
    faults: [...lines.flatMap(unplaced), ...grouped.flatMap(({ faults }) => faults)],
  };
}
