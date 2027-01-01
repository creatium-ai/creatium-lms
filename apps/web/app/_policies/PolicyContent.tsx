'use client';

import { styled } from '@mui/material/styles';
import type { JSX } from 'react';
import { AdminIcon } from '../admin/_ui/AdminIcon';
import { VisuallyHidden } from '../admin/_ui/parts';
import { GATE } from './copy';

export type PolicyWords = { kind: 'text'; text: string } | { kind: 'link'; url: string };

const Words = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  color: theme.maker.text.primary,
  textAlign: 'start',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}));

const Out = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  justifySelf: 'start',
  gap: theme.maker.space.xs,
  minHeight: 44,
  color: theme.maker.text.primary,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

/** Nothing but https is opened, whatever was stored. */
const isSafe = (url: string): boolean => URL.canParse(url) && new URL(url).protocol === 'https:';

/** The words of a policy as plain text, or the way to the company's own page. */
export function PolicyContent({ content }: { content: PolicyWords }): JSX.Element | null {
  if (content.kind === 'text') {
    return <Words>{content.text}</Words>;
  }
  return isSafe(content.url) ? (
    <Out href={content.url} target="_blank" rel="noopener noreferrer">
      {GATE.open}
      <AdminIcon name="openOut" size={18} />
      <VisuallyHidden>{GATE.opens}</VisuallyHidden>
    </Out>
  ) : null;
}
