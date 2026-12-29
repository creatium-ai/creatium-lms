'use client';

import { styled } from '@mui/material/styles';
import { SETUP } from '../_look/words';
import { Gap, PHONE } from './setup-styles';

// Use the space below the fields for one line so centering the sheet keeps the title still.
export const BrandGap = styled(Gap)(({ theme: { typography } }) => ({
  '&:has([data-read-website] ~ [role="alert"])': {
    marginBottom: `calc(-1 * ${typography.bodySm.fontSize} * ${typography.bodySm.lineHeight})`,
  },
}));

export const TabIcon = styled('span')(({ theme: { maker } }) => ({
  float: 'right',
  display: 'inline-flex',
  alignItems: 'center',
  gap: maker.space.xxs,
  marginBlock: -5,
  color: maker.text.secondary,
  '& img': { objectFit: 'contain' },
}));

export const LogoBox = styled('button')(({ theme: { maker } }) => ({
  display: 'grid',
  placeItems: 'center',
  boxSizing: 'border-box',
  width: '100%',
  height: 'clamp(76px, 14dvh, 104px)',
  padding: 12,
  border: `1px solid ${SETUP.fieldLine}`,
  borderRadius: 15,
  background: maker.scale.paper.white,
  color: maker.surface.action,
  font: 'inherit',
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
  '&:hover, &[data-over="true"]': { borderColor: maker.surface.action },
  '&:focus-visible': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '& > span': { display: 'flex', alignItems: 'center', gap: 10 },
  '& img': { display: 'block', maxWidth: 180, maxHeight: 52, objectFit: 'contain' },
  [PHONE]: { height: 76, borderRadius: 17, fontSize: 16, '& img': { maxHeight: 42 } },
}));

/** The dots under "Color": on a computer a little smaller than a finger needs. */
export const Colors = styled('div')(({ theme: { maker } }) => ({
  '& label:not(:has(:checked)), & button:not([data-set])': { borderColor: SETUP.fieldLine },
  '& label:has(:checked), & button[data-set]': { borderColor: maker.surface.action },
  '& button': { background: SETUP.button, color: maker.surface.action },
  '& button > svg': { width: 15, height: 15 },
  marginTop: 12,
  '& label, & button': { width: 42, height: 42 },
  '& > div, & > div > div': { gap: 14 },
  [PHONE]: {
    marginTop: 10,
    '& label, & button': { width: 44, height: 44 },
    '& > div, & > div > div': { gap: 13 },
  },
}));
