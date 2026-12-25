'use client';

import { styled } from '@mui/material/styles';
import type { JSX } from 'react';
import type { HeadingHere } from './headings';
import { CORNER, lead } from './part-styles';

const COPY = 'In this lesson';

const Box = styled('nav')(({ theme }) => ({
  margin: '0 0 1.5em',
  padding: '16px 20px',
  border: `1px solid var(--line, ${theme.maker.border.default})`,
  borderRadius: CORNER,
  // Also in the editor, which has its own look for lists and links.
  '&&&': {
    '& > p': { margin: '0 0 0.4em', fontWeight: 600, color: lead(theme) },
    '& > ul': { margin: 0, padding: 0, listStyle: 'none' },
    '& li': { margin: '0.25em 0' },
    '& li[data-level="3"]': { paddingInlineStart: '1.25em' },
    '& a': { textDecoration: 'none' },
    '& a:hover': { textDecoration: 'underline' },
  },
}));

/** The headings of the page, each a way to its place. */
export const PageContents = ({ headings }: { headings: HeadingHere[] }): JSX.Element => (
  <Box aria-label={COPY}>
    <p>{COPY}</p>
    <ul>
      {headings.map(({ id, text, level }) => (
        <li key={id} data-level={level}>
          <a href={`#${id}`}>{text}</a>
        </li>
      ))}
    </ul>
  </Box>
);
