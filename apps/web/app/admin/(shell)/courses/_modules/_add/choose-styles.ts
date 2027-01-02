'use client';

import { styled } from '@mui/material/styles';

/** Everything the first step offers. */
export const Chooser = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: 12,
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: 'repeat(3,minmax(0,1fr))',
    '& > ul, & > p, & > div > span': { gridColumn: '1/-1' },
  },
}));

/** The kinds without a card of their own, in the line above the cards. */
export const MoreChoices = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  columnGap: theme.maker.space.md,
  rowGap: 6,
  ...theme.typography.label,
  fontSize: 15,
  '& > span': { marginRight: 'auto' },
  // Easy to hit with a thumb, in a line that stays as low as its words.
  '& > button': {
    minHeight: theme.maker.controlHeight.input,
    marginBlock: -8.5,
    fontSize: theme.typography.caption.fontSize,
  },
  [theme.breakpoints.down('sm')]: {
    display: 'contents',
    '& > button': { order: 3, marginBlock: 0 },
    '& > [data-choice="course"]': { gridColumn: '1/-1' },
  },
}));
