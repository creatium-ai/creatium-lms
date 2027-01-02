'use client';

import { styled } from '@mui/material/styles';
import type { PageDoc, PageFootnote } from '@open-lms/contracts';
import { createContext, useContext, type JSX } from 'react';
import { lead, sized } from './part-styles';

const COPY = { title: 'Footnotes', back: 'Back to the text' } as const;

/** Every footnote of the page, in the order they are read. */
export const NotesHere = createContext<readonly PageFootnote[]>([]);

const isFootnote = (part: object): part is PageFootnote =>
  'type' in part && part.type === 'footnote';

/** From the first to the last, whatever part of the page they are in. */
export function footnotesOf(part: PageDoc | object): PageFootnote[] {
  if (isFootnote(part)) {
    return [part];
  }
  const inside = 'content' in part && Array.isArray(part.content) ? (part.content as object[]) : [];
  return inside.flatMap(footnotesOf);
}

const noteId = (number: number): string => `page-note-${number}`;
const markId = (number: number): string => `page-note-mark-${number}`;

const Mark = styled('a')({ scrollMarginTop: 96 });

export function FootnoteMark({ note }: { note: PageFootnote }): JSX.Element {
  const number = useContext(NotesHere).indexOf(note) + 1;
  return (
    <sup>
      <Mark id={markId(number)} href={`#${noteId(number)}`} aria-label={`Footnote ${number}`}>
        {number}
      </Mark>
    </sup>
  );
}

const List = styled('section')(({ theme }) => ({
  clear: 'both',
  marginTop: '2.5em',
  paddingTop: '1em',
  borderTop: `1px solid var(--line, ${theme.maker.border.default})`,
  fontSize: sized(15),
  '& ol': { margin: 0 },
  '& li': { scrollMarginTop: 96 },
  '& li:target': { color: lead(theme) },
  '& a': { marginInlineStart: 6, textDecoration: 'none' },
}));

/** What the footnotes say, at the end of the page. */
export function Footnotes(): JSX.Element | null {
  const notes = useContext(NotesHere);
  return notes.length > 0 ? (
    <List aria-label={COPY.title}>
      <ol>
        {notes.map(({ attrs }, at) => (
          <li key={at} id={noteId(at + 1)}>
            {attrs.text}
            <a href={`#${markId(at + 1)}`} aria-label={`${COPY.back}, footnote ${at + 1}`}>
              ↩
            </a>
          </li>
        ))}
      </ol>
    </List>
  ) : null;
}
