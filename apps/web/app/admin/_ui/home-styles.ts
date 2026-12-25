'use client';

import { styled } from '@mui/material/styles';
import { ShellLink } from './parts';

/** The rows of a list on one card; on a phone the rows sit on the page itself. */
export const RowsCard = styled('div')(({ theme }) => ({
  padding: '6px 22px',
  minWidth: 0,
  border: `1px solid ${theme.maker.additive.card.edge}`,
  borderRadius: theme.maker.additive.card.corner,
  background: theme.maker.additive.card.surface,
  [theme.breakpoints.down('md')]: { padding: 0, border: 0, borderRadius: 0, background: 'none' },
}));

export const Section = styled('section')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

export const SectionHead = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: theme.maker.space.sm,
}));

export const SectionTitle = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

export const SeeAll = styled(ShellLink)(({ theme }) => {
  const { space, text, corner, focusRing, border } = theme.maker;
  return {
    ...theme.typography.bodySm,
    display: 'inline-flex',
    alignItems: 'center',
    gap: space.xxs,
    minHeight: 44,
    borderRadius: corner.controlSm,
    color: text.link,
    fontWeight: theme.typography.fontWeightMedium,
    textDecoration: 'none',
    '&:hover': { color: text.linkHover },
    '&:focus-visible': {
      outline: `${focusRing.width}px solid ${border.focused}`,
      outlineOffset: focusRing.offset,
    },
  };
});
