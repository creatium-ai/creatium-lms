'use client';

import { styled } from '@mui/material/styles';
import { PHONE_CONTENT } from '../../../../_list/styles';

const WRAP = 'anywhere';

/** The cards, one under the other. The rows inside ask how wide this is, not the window. */
export const Cards = styled('div')({
  container: 'page / inline-size',
  display: 'grid',
  gap: 20,
  minWidth: 0,
});

/** Two cards side by side where both fit, each as tall as the other. */
export const Pair = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))',
  gap: 20,
  minWidth: 0,
});

/** A card of a pair. Its rows ask how wide the card is, not the page. */
export const Half = styled('div')({
  container: 'page / inline-size',
  display: 'grid',
  minWidth: 0,
  '& > section': { display: 'flex', flexDirection: 'column' },
  '& > section > :last-child': { flex: '1 1 auto', display: 'grid' },
});

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

/** The same in a card as tall as the one beside it: the button that ends it is at the bottom. */
export const Tall = styled(Stack)({
  display: 'flex',
  flexDirection: 'column',
  '& > button:last-child': { marginTop: 'auto' },
});

const ONE_COLUMN = 'minmax(0, 1fr)';
// Half a page: too narrow for three columns, wide enough for the buttons beside the text.
const HALF_CONTENT = '@container page (min-width: 440px) and (max-width: 559.95px)';

/**
 * Rows that share their columns, so what is in one row lines up with the next whatever each
 * row holds: two columns of text, then what can be done. One column on a phone.
 */
export const Rows = styled('ul')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `${ONE_COLUMN} ${ONE_COLUMN} auto`,
  columnGap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  minWidth: 0,
  [PHONE_CONTENT]: { gridTemplateColumns: ONE_COLUMN },
  [HALF_CONTENT]: {
    gridTemplateColumns: `${ONE_COLUMN} auto`,
    '& > li': { rowGap: 0 },
    '& > li > span': { gridColumn: 1 },
    '& > li > span + span + div': { gridColumn: 2, gridRow: '1 / span 2' },
  },
  '&[aria-busy="true"]': { opacity: 0.55 },
}));

/** The same with one column of text. */
export const WideRows = styled(Rows)({
  gridTemplateColumns: `${ONE_COLUMN} auto`,
  [PHONE_CONTENT]: { gridTemplateColumns: ONE_COLUMN },
  [HALF_CONTENT]: { gridTemplateColumns: `${ONE_COLUMN} auto` },
});

/** Rows that end in something small, which stays beside the text on a phone too. */
export const ShortRows = styled(Rows)({
  gridTemplateColumns: `${ONE_COLUMN} auto`,
  [PHONE_CONTENT]: { gridTemplateColumns: `${ONE_COLUMN} auto` },
});

export const Row = styled('li')(({ theme }) => ({
  gridColumn: '1 / -1',
  display: 'grid',
  gridTemplateColumns: 'subgrid',
  alignItems: 'center',
  rowGap: theme.maker.space.xs,
  minWidth: 0,
  paddingBlock: theme.maker.space.sm,
  '& + &': { borderTop: `1px solid ${theme.maker.border.default}` },
  '&:first-of-type': { paddingTop: 0 },
  '&:last-of-type': { paddingBottom: 0 },
}));

/** At the end of a row; under its text, from the start, on a phone. */
export const RowActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  gap: theme.maker.space.xs,
  [PHONE_CONTENT]: { justifyContent: 'flex-start' },
  [HALF_CONTENT]: { justifyContent: 'flex-end' },
}));

export const Name = styled('span')(({ theme }) => ({
  ...theme.typography.label,
  minWidth: 0,
  color: theme.maker.text.primary,
  overflowWrap: WRAP,
}));

export const Value = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  minWidth: 0,
  color: theme.maker.text.primary,
  overflowWrap: WRAP,
}));

/** A message that takes the focus when the control that was used is gone. */
export const Said = styled('div')({ minWidth: 0, '&:focus': { outline: 'none' } });

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const Term = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  color: theme.maker.text.secondary,
}));

export const Subhead = styled('h3')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  color: theme.maker.text.primary,
}));

export const TokenText = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xxs,
  minWidth: 0,
}));

export const NameLine = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  minWidth: 0,
}));

/** When a token was made and used: on one line while there is room, wrapping as whole facts. */
export const Facts = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  gap: `0 ${theme.maker.space.md}px`,
  minWidth: 0,
  color: theme.maker.text.secondary,
}));

/** A few plain paragraphs, kept to a width that reads well. */
export const Prose = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gap: theme.maker.space.xs,
  maxWidth: 680,
  color: theme.maker.text.secondary,
  '& p': { margin: 0 },
  '& a': { color: theme.maker.text.link, textUnderlineOffset: 3 },
}));
