import type { CSSObject, Theme } from '@mui/material/styles';
import { MAX_INDENT, type LineLook } from '@open-lms/contracts';
import { lead } from './part-styles';

/** What says in the page how a line stands. */
export const placed = ({ align, indent, spacing }: LineLook = {}) => ({
  ...(align && { 'data-align': align }),
  ...(indent && { 'data-indent': indent }),
  ...(spacing && { 'data-spacing': spacing }),
});

const indents = (step: number): CSSObject =>
  Object.fromEntries(
    Array.from({ length: MAX_INDENT }, (_, at) => [
      `& [data-indent="${at + 1}"]`,
      { marginInlineStart: (at + 1) * step },
    ]),
  );

/** Lines with a place of their own, and lists of things to do. */
export const lineLooks = (theme: Theme): CSSObject => ({
  '& [data-align="center"]': { textAlign: 'center' },
  '& [data-align="end"]': { textAlign: 'end' },
  '& [data-align="justify"]': { textAlign: 'justify' },
  '& [data-spacing="tight"]': { lineHeight: 1.3 },
  '& [data-spacing="wide"]': { lineHeight: 2.1 },
  ...indents(32),
  [theme.breakpoints.down('sm')]: indents(16),
  '& ul[data-type="taskList"]': { listStyle: 'none', paddingInlineStart: 0 },
  '& ul[data-type="taskList"] > li': {
    display: 'flex',
    gap: 10,
    '& > label': { flex: 'none', height: '1.65em', display: 'grid', placeItems: 'center' },
    '& > label > input': { width: 18, height: 18, margin: 0, accentColor: lead(theme) },
    '& > div': { flex: '1 1 0', minWidth: 0 },
    '& > div > p': { margin: 0 },
  },
});
