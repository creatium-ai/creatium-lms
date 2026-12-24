'use client';

import { styled, type Theme } from '@mui/material/styles';
import * as S from './outline-styles';

const CIRCLE = 44;
const PHONE_CIRCLE = 26;

/** The pale gold of a number and of a check: the design's light gold, softened with paper. */
export const paleGold = ({ maker }: Theme): string =>
  `color-mix(in srgb, ${maker.additive.designColour.goldSheen.top} 75%, ${maker.scale.paper.white})`;

export const Modules = styled(S.Modules)({ gap: 0 });

export const Empty = styled('div')({ padding: '10px 0 14px' });

/** A module as a plain line on the page, with a thin line between two of them. */
export const Module = styled('div')(({ theme }) => ({
  minWidth: 0,
  '& + &': { borderTop: S.line(theme) },
}));

export const Toggle = styled(S.ModuleToggle)(({ theme }) => ({
  gridTemplateColumns: `${CIRCLE}px minmax(0, 1fr) auto auto`,
  gap: 18,
  minHeight: 98,
  padding: '14px 8px 14px 0',
  fontSize: 18,
  fontWeight: theme.typography.fontWeightMedium,
  letterSpacing: 0,
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: `${PHONE_CIRCLE}px minmax(0, 1fr) auto auto`,
    gap: 12,
    minHeight: 52,
    padding: '8px 0',
    fontSize: 15,
    '& > span:nth-of-type(3)': { fontSize: 12.5 },
    '& > svg': { width: 18, height: 18 },
  },
}));

/** Its place in the course. */
export const Number = styled('span')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  placeItems: 'center',
  width: CIRCLE,
  height: CIRCLE,
  borderRadius: '50%',
  background: paleGold(theme),
  color: theme.maker.scale.gold['800'],
  fontSize: 15.5,
  fontWeight: 600,
  [theme.breakpoints.down('sm')]: { width: PHONE_CIRCLE, height: PHONE_CIRCLE, fontSize: 12 },
}));

/** What is in it. A phone has the name only. */
export const Line = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  marginTop: 3,
  color: theme.maker.text.secondary,
  fontSize: 14.5,
  fontWeight: 400,
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));

/** What a module opens to: each icon under the number, each name under the module's. */
export const Items = styled(S.Items)(({ theme }) => ({
  paddingBottom: 14,
  '&& > li': {
    gridTemplateColumns: `${CIRCLE}px minmax(0, 1fr)`,
    gap: 18,
    padding: '8px 0',
    border: 0,
  },
  // Its type is always in the line: there is no column for it here.
  '&& [data-type]': { display: 'inline' },
  [theme.breakpoints.down('sm')]: {
    '&& > li': { gridTemplateColumns: `${PHONE_CIRCLE}px minmax(0, 1fr)`, gap: 12 },
    '&& > li > div > :first-child': { fontSize: 14 },
  },
}));

export const Kind = styled('span')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  color: theme.maker.scale.gold['600'],
}));
