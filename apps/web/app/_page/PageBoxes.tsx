'use client';

import type { PageFold, PageNote, PageTable } from '@open-lms/contracts';
import type { JSX } from 'react';
import { Paragraph, Parts } from './PageWords';
import { colored } from './word-colors';

const COPY = { table: 'Table', more: 'More' } as const;

export const Note = ({ content }: PageNote): JSX.Element => (
  <aside role="note">
    <Parts content={content} />
  </aside>
);

/** A title a browser opens and closes by itself, with a press, a key or a screen reader. */
export function FoldOut({ content: [title, body] }: PageFold): JSX.Element {
  const words = (title.content ?? []).map(({ text }) => text).join('');
  return (
    <details>
      <summary>{words.trim() || COPY.more}</summary>
      <div data-fold>
        <Parts content={body.content} />
      </div>
    </details>
  );
}

type Row = PageTable['content'][number];
type Cell = Row['content'][number];

function CellHere({ cell, scope }: { cell: Cell; scope: 'col' | 'row' }): JSX.Element {
  const { type, attrs: { colspan, rowspan, color } = {}, content } = cell;
  const look = { colSpan: colspan, rowSpan: rowspan, ...(color && colored('cell', color)) };
  const lines = content.map((line, place) => <Paragraph key={place} {...line} />);
  const named = content.some((line) =>
    line.content?.some(
      (word) => word.type === 'math' || (word.type === 'text' && word.text.trim()),
    ),
  );
  return type === 'tableHeader' && named ? (
    <th scope={scope} {...look}>
      {lines}
    </th>
  ) : (
    <td {...look}>{lines}</td>
  );
}

const widthsOf = ({ content }: PageTable): number[] =>
  (content[0]?.content ?? []).flatMap(
    ({ attrs: { colspan = 1, colwidth } = {} }) => colwidth ?? Array<number>(colspan).fill(0),
  );

/** The least room a column has, where its author gave it no width. */
const LEAST = 96;

/** The columns its author gave a width. Where all have one, the table is as wide as they are. */
function Columns({ widths }: { widths: number[] }): JSX.Element {
  return (
    <colgroup>
      {widths.map((width, at) => (
        <col key={at} style={width > 0 ? { width } : undefined} />
      ))}
    </colgroup>
  );
}

/** A wide table moves in itself. It can have the focus, so the arrow keys can move it too. */
export function TableHere(table: PageTable): JSX.Element {
  const widths = widthsOf(table);
  const isSet = widths.every((width) => width > 0);
  const width = widths.reduce((sum, one) => sum + (one || LEAST), 0);
  return (
    <div data-table role="group" aria-label={COPY.table} tabIndex={0}>
      <table style={isSet ? { width } : { minWidth: width }}>
        {widths.some((one) => one > 0) ? <Columns widths={widths} /> : null}
        <tbody>
          {table.content.map((row, at) => (
            <tr key={at}>
              {row.content.map((cell, place) => (
                <CellHere key={place} cell={cell} scope={at === 0 ? 'col' : 'row'} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
