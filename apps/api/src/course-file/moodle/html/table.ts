import {
  columnsOf,
  isEven,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  type PageBlock,
  type PageCell,
  type PageTable,
} from '@open-lms/contracts';
import { attributeOf, type Element, type Node } from '../../../website-brand/elements.js';
import { forBox, paragraph } from './lines.js';

const PARTS = ['thead', 'tbody', 'tfoot'];

const named = (nodes: readonly Node[], names: readonly string[]): Element[] =>
  nodes.filter((node): node is Element => 'tagName' in node && names.includes(node.tagName));

/** The rows of this table, not those of a table in it. */
const rowsOf = (table: Element): Element[] =>
  named(table.childNodes, ['tr', ...PARTS]).flatMap((part) =>
    part.tagName === 'tr' ? [part] : named(part.childNodes, ['tr']),
  );

function spanOf(cell: Element, name: string): number {
  const given = attributeOf(cell, name)?.trim() ?? '';
  return /^[1-9]\d{0,2}$/.test(given) ? Number(given) : 1;
}

const fits = (table: PageTable): boolean =>
  table.content.length > 0 &&
  table.content.length <= MAX_TABLE_ROWS &&
  columnsOf(table) > 0 &&
  columnsOf(table) <= MAX_TABLE_COLUMNS &&
  isEven(table);

/**
 * A table, and after it what no cell can hold. One with cells that leave gaps, or with more of them
 * than a page takes, becomes its lines in the order they are read.
 */
export function tableIn(
  element: Element,
  read: (nodes: readonly Node[]) => PageBlock[],
): PageBlock[] {
  const after: PageBlock[] = [];
  const cellOf = (cell: Element): PageCell => {
    const { lines, after: rest } = forBox(read(cell.childNodes));
    after.push(...rest);
    return {
      type: cell.tagName === 'th' ? 'tableHeader' : 'tableCell',
      attrs: { colspan: spanOf(cell, 'colspan'), rowspan: spanOf(cell, 'rowspan') },
      content: lines.length > 0 ? lines : [paragraph([])],
    };
  };
  const content = rowsOf(element).map((row) => ({
    type: 'tableRow' as const,
    content: named(row.childNodes, ['td', 'th']).map(cellOf),
  }));
  const table: PageTable = { type: 'table', content };
  const caption = named(element.childNodes, ['caption']).flatMap((one) => read(one.childNodes));
  if (fits(table)) {
    return [...caption, table, ...after];
  }
  const lines = content.flatMap((row) => row.content.flatMap((cell) => cell.content));
  return [...caption, ...lines.filter((line) => line.content?.length), ...after];
}
