import type { PageParagraph, PageTable } from '@open-lms/contracts';
import type { EditorNode } from './clean-doc';

type Cell = PageTable['content'][number]['content'][number];

const emptyLike = ({ type }: Cell): Cell => ({ type, content: [{ type: 'paragraph' }] });

/** A cell over more columns than one is that many cells: a page has no other kind. */
function cellsOf(node: EditorNode, lineOf: (node: EditorNode) => PageParagraph): Cell[] {
  const cell: Cell = {
    type: node.type === 'tableHeader' ? 'tableHeader' : 'tableCell',
    content: node.content?.length ? node.content.map(lineOf) : [{ type: 'paragraph' }],
  };
  const { colspan } = node.attrs ?? {};
  const more = typeof colspan === 'number' ? Math.max(0, colspan - 1) : 0;
  return [cell, ...Array.from({ length: more }, () => emptyLike(cell))];
}

/** A table with rows of the same length. One with nothing in it is left out. */
export function tableOf(
  { content = [] }: EditorNode,
  lineOf: (node: EditorNode) => PageParagraph,
): PageTable[] {
  const rows = content
    .map((row) => (row.content ?? []).flatMap((cell) => cellsOf(cell, lineOf)))
    .filter((cells) => cells.length > 0);
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  const full = rows.map((cells) => {
    const last = cells.at(-1);
    const missing = last ? Array.from({ length: width - cells.length }, () => emptyLike(last)) : [];
    return { type: 'tableRow' as const, content: [...cells, ...missing] };
  });
  return full.length > 0 ? [{ type: 'table', content: full }] : [];
}
