'use client';

import type { PageFold, PageNote, PageTable } from '@open-lms/contracts';
import type { JSX } from 'react';
import { Paragraph, Parts } from './PageWords';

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

const Cells = ({ row, isFirst }: { row: Row; isFirst: boolean }): JSX.Element => (
  <tr>
    {row.content.map(({ type, content }, at) => {
      const lines = content.map((line, place) => <Paragraph key={place} {...line} />);
      const named = content.some((line) =>
        line.content?.some((word) => word.type === 'text' && word.text.trim()),
      );
      return type === 'tableHeader' && named ? (
        <th key={at} scope={isFirst ? 'col' : 'row'}>
          {lines}
        </th>
      ) : (
        <td key={at}>{lines}</td>
      );
    })}
  </tr>
);

/** A wide table moves in itself. It can have the focus, so the arrow keys can move it too. */
export const TableHere = ({ content }: PageTable): JSX.Element => (
  <div data-table role="group" aria-label={COPY.table} tabIndex={0}>
    <table>
      <tbody>
        {content.map((row, at) => (
          <Cells key={at} row={row} isFirst={at === 0} />
        ))}
      </tbody>
    </table>
  </div>
);
