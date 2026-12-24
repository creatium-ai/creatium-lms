'use client';

import { styled, type CSSObject } from '@mui/material/styles';
import { SETUP, SOFT } from '../_look/words';
import { PHONE } from './setup-styles';

export const Product = styled('span')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifySelf: 'start',
  gap: 9,
  fontSize: 17,
  fontWeight: 600,
  letterSpacing: '-0.03em',
  color: theme.maker.surface.action,
  '& img': { display: 'block', height: 25, maxWidth: 200, objectFit: 'contain' },
  [PHONE]: { display: 'none' },
}));

const CIRCLE: CSSObject = {
  display: 'grid',
  placeItems: 'center',
  width: 29,
  height: 29,
  borderRadius: 999,
  fontStyle: 'normal',
  fontWeight: 500,
  [PHONE]: { width: 26, height: 26, fontSize: 12.5 },
};

const UNSEEN: CSSObject = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
};

/** The smallest phones: four steps and Skip still fit on one line. */
const SMALL = '@media (max-width: 359.95px)';

/** A phone has room for the name of the step someone is on; the others keep theirs unseen. */
export const Steps = styled('ol')(({ theme: { maker } }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  fontSize: 13.5,
  color: SOFT,
  '& li': {
    display: 'flex',
    alignItems: 'center',
    gap: 9,
    padding: '5px 16px 5px 5px',
    borderRadius: 999,
  },
  '& i': { ...CIRCLE, background: SETUP.gold, color: SETUP.goldInk },
  '& [aria-current]': {
    background: maker.surface.action,
    color: maker.scale.paper.white,
    fontWeight: 500,
  },
  '& [aria-current] i': { background: maker.scale.paper.white, color: maker.surface.action },
  [PHONE]: {
    gap: 6,
    fontSize: 13,
    '& li': { padding: '4px 15px 4px 4px' },
    '& li:not([aria-current])': { padding: 0, gap: 0 },
    '& li:not([aria-current]) > b': UNSEEN,
  },
  '& b': { fontWeight: 'inherit', whiteSpace: 'nowrap' },
  [SMALL]: {
    gap: 4,
    '& [aria-current]': { gap: 6, paddingRight: 11 },
  },
}));
