'use client';

import { styled } from '@mui/material/styles';
import type { PolicyWords } from '@open-lms/contracts';
import dynamic from 'next/dynamic';
import type { JSX } from 'react';
import { AdminIcon } from '../admin/_ui/AdminIcon';
import { VisuallyHidden } from '../admin/_ui/parts';
import { GATE } from './copy';

/**
 * What draws a lesson draws a policy. It is there from the server at once, and its script comes
 * only for a policy that needs it. The editor is never part of it.
 */
const Page = dynamic(() => import('../_page/PageBody').then(({ PageBody }) => PageBody));
/** A policy has no pictures: the contract takes none. */
const noPicture = (): string => '';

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

/** The words of a policy as they were written, or the way to the company's own page. */
export function PolicyContent({ content }: { content: PolicyWords }): JSX.Element | null {
  if (content.kind === 'page') {
    return <Page doc={content.doc} pictureAt={noPicture} />;
  }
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
