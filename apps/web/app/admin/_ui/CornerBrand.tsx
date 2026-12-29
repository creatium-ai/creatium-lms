'use client';

import { styled } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { BrandName, type EntryBrand } from '../_entry/BrandName';

const Corner = styled('span')(({ theme }) => ({
  position: 'absolute',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  top: 26,
  left: 32,
  maxWidth: 160,
  fontSize: 17,
  fontWeight: 700,
  letterSpacing: '-0.02em',
  color: theme.maker.scale.teal['700'],
  '& img': { display: 'block', height: 20, maxWidth: '100%', objectFit: 'contain' },
  '& > span': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // The steps need the whole row there.
  [theme.breakpoints.down('md')]: { display: 'none' },
  [SHORT_SCREEN]: { display: 'none' },
}));

/** Whose LMS this is, in the corner of a page that has no menu. */
export const CornerBrand = ({
  logo,
  brand,
}: {
  logo: string | null;
  brand: EntryBrand;
}): JSX.Element => (
  <Corner title={(logo ?? brand.picture) ? undefined : brand.name}>
    <BrandName name={brand.name} picture={logo ?? brand.picture} markSize={24} />
  </Corner>
);
