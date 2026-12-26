import type { CSSObject, Theme } from '@mui/material/styles';

/** While the library is the step that is open. */
export const IN_LIBRARY = '&:has([data-library]:not([hidden]))';
const column: CSSObject = { display: 'flex', flexDirection: 'column', minHeight: 0 };

/** Wider, and only its items scroll: the search and the buttons stay in view. */
export const inLibrary = ({ breakpoints }: Theme): CSSObject => ({
  [breakpoints.up('sm')]: { width: 'min(1000px, 100%)' },
  [breakpoints.down('sm')]: { height: 'calc(100dvh - 24px)' },
  '@media (min-height: 500px) and (min-width: 560px)': {
    height: 'clamp(460px, 70dvh, 760px)',
    '&[data-dividers] > :first-child': { paddingBlock: '22px 8px' },
    '&[data-dividers] > :nth-child(3)': { paddingBlock: 14 },
  },
  // All but a phone on its side, which is too low for a list of its own: the whole step scrolls.
  '@media (min-height: 500px), (max-width: 559.95px)': {
    '& [data-overlay="body"]': { ...column, overflow: 'hidden' },
    '&[data-dividers] > :nth-child(2)': { paddingBottom: 0 },
    '& [data-in-dialog]': { ...column, flex: 1 },
    '& [data-library]': { ...column, flex: 1, '& > *': { flex: 1, minHeight: 0 } },
  },
});
