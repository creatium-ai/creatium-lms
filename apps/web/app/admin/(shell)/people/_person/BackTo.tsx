'use client';

import { styled } from '@mui/material/styles';
import { ChevronLeftIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink } from '../../../_ui/parts';

const BackLink = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.maker.space.xxs,
  minHeight: 24,
  color: theme.maker.text.secondary,
  textDecoration: 'none',
  borderRadius: theme.maker.corner.controlSm,
  '&:hover': { color: theme.maker.text.link },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '@media (pointer: coarse)': { minHeight: 44 },
}));

/** The way back to the list this page was opened from. */
export function BackTo({ href, label }: { href: string; label: string }): JSX.Element {
  return (
    <nav aria-label="Breadcrumb">
      <BackLink href={href}>
        <ChevronLeftIcon size={16} />
        {label}
      </BackLink>
    </nav>
  );
}
