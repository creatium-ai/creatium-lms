import { type Measured } from './measure.js';

const HEADS = ['Read', 'p50 ms', 'p95 ms', 'queries', 'budget ms', ''] as const;

export const isOver = ({ p95, budgetMs }: Measured): boolean => p95 > budgetMs;

const cellsOf = (row: Measured): string[] => [
  row.name,
  row.p50.toFixed(1),
  row.p95.toFixed(1),
  String(row.queries),
  String(row.budgetMs),
  isOver(row) ? 'OVER' : '',
];

/** The reads as lines of a table, in the order they were measured. */
export function tableOf(rows: readonly Measured[]): string[] {
  const lines = [[...HEADS], ...rows.map(cellsOf)];
  const widths = HEADS.map((_head, at) => Math.max(...lines.map((cells) => cells[at].length)));
  const lineOf = (cells: string[]) =>
    cells
      .map((cell, at) => (at === 0 ? cell.padEnd(widths[at]) : cell.padStart(widths[at])))
      .join('  ')
      .trimEnd();
  return lines.map(lineOf);
}
