// Making courses from a CSV file, as the real API does it (apps/api/src/course-spreadsheet): the same
// answers and reasons, for as much as a test's file needs.
import { createHash, randomUUID } from 'node:crypto';
import {
  IMPORT_CHANGED_SINCE,
  SPREADSHEET_COLUMNS,
  SPREADSHEET_KINDS,
  type CourseContent,
  type SpreadsheetCheckResponse,
  type SpreadsheetColumn,
  type SpreadsheetFault,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { cellsOf } from './people-import.ts';

type Cells = Record<SpreadsheetColumn, string>;
interface FileLine {
  line: number;
  cells: Cells;
}

export interface GivenCourse {
  title: string;
  description: string;
  category: string | null;
  modules: { title: string; items: { title: string; content: CourseContent }[] }[];
}

const NEEDED: readonly SpreadsheetColumn[] = ['course', 'lesson', 'address'];

function linesOf(text: string): { lines: FileLine[]; ignored: string[] } | null {
  const [first = '', ...rest] = text.replace(/^\uFEFF/, '').split(/\r\n|\n/);
  const names = cellsOf(first, ',').map((name) => name.toLowerCase());
  if (NEEDED.some((name) => !names.includes(name))) {
    return null;
  }
  const lines = rest.flatMap((whole, at): FileLine[] => {
    const found = cellsOf(whole, ',');
    const cells = Object.fromEntries(
      SPREADSHEET_COLUMNS.map((name) => [name, found[names.indexOf(name)] ?? '']),
    ) as Cells;
    return whole.trim() === '' ? [] : [{ line: at + 2, cells }];
  });
  const isKnown = (name: string) => (SPREADSHEET_COLUMNS as readonly string[]).includes(name);
  return { lines, ignored: names.filter((name) => !isKnown(name)) };
}

function faultsOf({ line, cells }: FileLine): SpreadsheetFault[] {
  const missing = NEEDED.filter((column) => cells[column] === '').map((column) => ({
    line,
    column,
    reason: 'missing' as const,
  }));
  const isKind = (SPREADSHEET_KINDS as readonly string[]).includes(cells.kind || 'link');
  return [
    ...missing,
    ...(isKind ? [] : [{ line, column: 'kind', reason: 'unknown_kind' } as const]),
    ...(cells.address.startsWith('http://')
      ? [{ line, column: 'address', reason: 'not_https' } as const]
      : []),
  ];
}

const contentOf = ({ kind, address }: Cells): CourseContent =>
  ({ kind: kind || 'link', url: address, completionRule: 'on_confirm' }) as CourseContent;

/** The items by name, in the order in which the names come. */
const grouped = <Item>(items: readonly Item[], nameOf: (item: Item) => string) =>
  [...new Set(items.map(nameOf))].map(
    (name) => [name, items.filter((item) => nameOf(item) === name)] as const,
  );

const coursesOf = (lines: readonly FileLine[]): GivenCourse[] =>
  grouped(lines, ({ cells }) => cells.course).map(([title, own]) => ({
    title,
    description: own.find(({ cells }) => cells.description)?.cells.description ?? '',
    category: own.find(({ cells }) => cells.category)?.cells.category ?? null,
    modules: grouped(own, ({ cells }) => cells.module || 'Module 1').map(([name, inside]) => ({
      title: name,
      items: inside.map(({ cells }) => ({ title: cells.lesson, content: contentOf(cells) })),
    })),
  }));

const seenOf = (text: string, here: readonly string[]): string =>
  createHash('sha256')
    .update(JSON.stringify([text, here]))
    .digest('hex');

interface Read {
  courses: GivenCourse[];
  check: SpreadsheetCheckResponse;
}

function read(text: string, titles: readonly string[]): Read | null {
  const file = linesOf(text);
  if (file === null) {
    return null;
  }
  const courses = coursesOf(file.lines);
  const faults = file.lines.flatMap(faultsOf);
  const here = titles.filter((title) => courses.some((course) => course.title === title));
  const check: SpreadsheetCheckResponse = {
    encoding: 'utf-8',
    ignoredColumns: file.ignored,
    courses: courses.map(({ title, modules }) => ({
      title,
      modules: modules.length,
      lessons: modules.reduce((sum, { items }) => sum + items.length, 0),
      exists: here.includes(title),
    })),
    faults,
    faultsLeftOut: 0,
    ...(faults.length === 0 && { checked: { send: randomUUID(), seen: seenOf(text, here) } }),
  };
  return { courses, check };
}

const badFile = (path: string): Answer => failure('validation_failed', [{ path, message: 'mock' }]);

export function checkSpreadsheet(text: string, titles: readonly string[]): Answer {
  const file = read(text, titles);
  return file ? { status: 200, body: file.check } : badFile('file.columns');
}

export interface ImportCall {
  text: string;
  titles: readonly string[];
  query: URLSearchParams;
  /** The courses each import made, by its key. */
  sent: Map<string, number>;
  make: (course: GivenCourse) => void;
}

export function importSpreadsheet({ text, titles, query, sent, make }: ImportCall): Answer {
  const key = query.get('send') ?? '';
  const known = sent.get(key);
  if (known !== undefined) {
    return { status: 200, body: { outcome: 'already_made', courses: known } };
  }
  const file = read(text, titles);
  if (!file?.check.checked) {
    return badFile('file.columns');
  }
  if (file.check.checked.seen !== query.get('seen')) {
    return failure('conflict', [{ path: IMPORT_CHANGED_SINCE, message: 'mock' }]);
  }
  file.courses.forEach(make);
  sent.set(key, file.courses.length);
  return { status: 200, body: { outcome: 'made', courses: file.courses.length } };
}
