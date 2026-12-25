import type { CSSObject, Theme } from '@mui/material/styles';

/** A small card that says one thing in a few lines, in the design system's own sizes. */
export const summaryCard = (theme: Theme): CSSObject => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.maker.space.xxs,
  minWidth: 0,
  padding: theme.maker.space.md,
  color: theme.maker.scale.teal['700'],
});

/** The one that counts most, or the one chosen: the brand's color, with light words. */
export const filledCard = ({ maker }: Theme): CSSObject => ({
  borderColor: maker.border.onDark,
  backgroundImage: `linear-gradient(150deg, ${maker.scale.teal['600']} 0%, ${maker.scale.teal['800']} 50%, ${maker.scale.teal['900']} 100%)`,
  color: maker.scale.paper['50'],
  '& > *': { color: 'inherit' },
});

/** Two cards in a row where it is narrow. */
export const summaryRow = (theme: Theme): CSSObject => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: theme.maker.space.sm,
  margin: 0,
  padding: 0,
  minWidth: 0,
});
