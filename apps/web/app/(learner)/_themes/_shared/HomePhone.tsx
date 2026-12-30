'use client';

import { styled } from '@mui/material/styles';
import type { JSX, ReactNode } from 'react';
import { PHONE_COPY as COPY } from '../../../_phone/copy';

const Card = styled('section')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.maker.space.xl,
  width: '100%',
  maxWidth: theme.breakpoints.values.sm,
  boxSizing: 'border-box',
  alignSelf: 'center',
  marginTop: theme.maker.space.xl,
  padding: theme.maker.space.md,
  paddingInlineStart: theme.maker.space.xl,
  background: theme.maker.surface.card,
  border: `${theme.maker.borderWidth.default}px solid ${theme.maker.border.default}`,
  borderRadius: theme.maker.corner.container,
  '& h2': {
    ...theme.typography.sectionTitle,
    fontFamily: 'inherit',
    margin: 0,
    color: theme.maker.scale.teal[700],
  },
  '& p': {
    ...theme.typography.body,
    fontFamily: 'inherit',
    fontWeight: theme.typography.fontWeightRegular,
    margin: 0,
    color: theme.maker.text.secondary,
  },
  // Nobody scans the screen of the phone they hold.
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));

/** The way from this computer to the same LMS on a phone. */
export function HomePhone({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Card aria-label={COPY.title}>
      <div>
        <h2>{COPY.title}</h2>
        <p>{COPY.how}</p>
      </div>
      {children}
    </Card>
  );
}
