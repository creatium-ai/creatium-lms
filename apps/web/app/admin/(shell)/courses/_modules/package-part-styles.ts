'use client';

import { styled } from '@mui/material/styles';

export const PackageArea = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  // It takes focus from a script only.
  '&:focus': { outline: 'none' },
}));

/** A part of the upload page, without the card it has there. */
export const Plain = styled('div')({
  minWidth: 0,
  // Twice, to win over the card's own class.
  // Without padding, the card's rounded corners would cut the first letters.
  '&& > *': { padding: 0, border: 0, borderRadius: 0, background: 'none', boxShadow: 'none' },
});

/** Buttons under what a notice says. */
export const Below = styled('div')(({ theme }) => ({ marginTop: theme.maker.space.sm }));
