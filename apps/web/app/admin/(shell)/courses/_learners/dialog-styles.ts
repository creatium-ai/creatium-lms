'use client';

import { styled } from '@mui/material/styles';
import { Button } from '@open-lms/maker-ui';
import { WARNING } from '../../../../_brand/warning';

const line = 'color-mix(in srgb, currentColor 10%, transparent)';

/** How far they are, in words and as a bar that takes the rest of the line. */
export const Reached = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  color: theme.maker.text.secondary,
  '& > [aria-hidden]': { flex: 1, height: 4 },
}));

/** One fact to a line: what it is, then its value at the end. */
export const Facts = styled('dl')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  paddingTop: 12,
  borderTop: `1px solid ${line}`,
  '& > div': { display: 'flex', justifyContent: 'space-between', gap: 24, padding: '8px 0' },
  '& dt': { minWidth: 0, overflowWrap: 'anywhere', color: theme.maker.text.secondary },
  '& dd': {
    margin: 0,
    minWidth: 0,
    overflowWrap: 'anywhere',
    textAlign: 'right',
    fontWeight: theme.typography.fontWeightMedium,
  },
  '& dd[data-tone="bad"]': { color: WARNING.words },
}));

export const Heading = styled('h3')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: '12px 0 0',
  padding: '20px 0 8px',
  borderTop: `1px solid ${line}`,
  color: theme.maker.scale.teal['700'],
  fontWeight: 600,
  '& + dl': { paddingTop: 0, borderTop: 0 },
}));

export const More = styled(Button)({ '&&': { height: 44, paddingInline: 0 } });

/** A phone has them under each other at full width; the way to take someone out is words only. */
export const Changes = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'row-reverse',
  justifyContent: 'space-between',
  gap: theme.maker.space.xs,
  width: '100%',
  '& > :only-child': { marginRight: 'auto' },
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    '& button': { width: '100%', height: 46 },
  },
}));

/** What changes how the course stands for them, side by side. A phone has each on its own line. */
export const Group = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  gap: theme.maker.space.xs,
  '&:empty': { display: 'none' },
  [theme.breakpoints.down('sm')]: { display: 'contents' },
}));

/** Brown, as everywhere in the admin where something is taken away. */
export const RemoveButton = styled(Button)(({ theme }) => ({
  '&&:not(:disabled)': { color: WARNING.strong },
  [theme.breakpoints.up('sm')]: { '&&': { paddingInline: 0 } },
}));
