'use client';

import { styled } from '@mui/material/styles';
import { ChevronDownIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';

const Details = styled('details')(({ theme }) => ({
  minWidth: 0,
  '& > summary': {
    ...theme.typography.label,
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.maker.space.xs,
    minHeight: 44,
    borderRadius: theme.maker.corner.controlSm,
    color: theme.maker.scale.teal['700'],
    cursor: 'pointer',
    listStyle: 'none',
    '&::-webkit-details-marker': { display: 'none' },
    '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  },
  '&[open] > summary > svg': { transform: 'rotate(180deg)' },
}));

const Body = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  marginTop: theme.maker.space.sm,
  minWidth: 0,
}));

/** One line that opens to the rest, for what few people need. Closed until it is asked for. */
export const More = ({ title, children }: { title: string; children: ReactNode }): JSX.Element => (
  <Details>
    <summary>
      {title}
      <ChevronDownIcon size={20} />
    </summary>
    <Body>{children}</Body>
  </Details>
);
