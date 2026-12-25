'use client';

import { styled } from '@mui/material/styles';
import { SectionCard } from '@open-lms/maker-ui';
import { ShellLink } from '../../../_ui/parts';
import { ROOMY } from './styles';

/** Marks the button in the head of the panel. */
export const GIVE = 'data-give';

/** The panel of the role that is picked. Its button is as wide as the panel where that is narrow. */
export const Panel = styled(SectionCard)({
  '@container page (max-width: 559.95px)': {
    [`& > * > :has(> [${GIVE}])`]: { flex: '1 1 100%' },
    [`& [${GIVE}], & [${GIVE}] button`]: { width: '100%' },
  },
});

/** Who has the role beside what they can do, one above the other on a phone. */
export const Columns = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
  [ROOMY]: {
    gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)',
    columnGap: theme.maker.space.xl,
  },
}));

export const Column = styled('section')({ minWidth: 0 });

export const ColumnTitle = styled('h3')(({ theme }) => ({
  ...theme.typography.cardTitle,
  margin: 0,
  paddingBottom: theme.maker.space.xs,
  borderBottom: `1px solid ${theme.maker.border.default}`,
  color: theme.maker.scale.teal['700'],
}));

export const Lines = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  '& > li': {
    ...theme.typography.bodySm,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.maker.space.sm,
    paddingBlock: theme.maker.space.sm,
    color: theme.maker.text.primary,
  },
  '& > li + li': { borderTop: `1px solid ${theme.maker.border.default}` },
  '& svg': { flex: 'none', color: theme.maker.scale.teal['600'] },
}));

/** A link inside a sentence. The padding widens what can be tapped without moving the lines. */
export const InlineLink = styled(ShellLink)(({ theme }) => ({
  paddingBlock: theme.maker.space.sm,
  color: theme.maker.border.focused,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));
