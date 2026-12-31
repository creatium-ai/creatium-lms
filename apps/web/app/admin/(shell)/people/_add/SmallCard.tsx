'use client';

import { styled } from '@mui/material/styles';
import type { JSX, ReactNode } from 'react';
import { Card } from '../../../_ui/parts';
import { BackTo } from '../_person/BackTo';

const WIDTH = 520;
/** For what is read line by line, such as the lines of a file. */
const WIDE = 880;
const PHONE = '@container small (max-width: 559.95px)';

const Page = styled('div')(({ theme }) => ({
  container: 'small / inline-size',
  display: 'grid',
  gap: theme.maker.space.lg,
  minWidth: 0,
}));

/** Centered under the way back. A phone has its content on the page itself. */
const Middle = styled(Card)(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  width: '100%',
  maxWidth: WIDTH,
  minWidth: 0,
  margin: '0 auto',
  padding: '34px 36px 32px',
  borderRadius: 28,
  '&[data-wide]': { maxWidth: WIDE },
  [PHONE]: { padding: 0, border: 0, borderRadius: 0, background: 'none' },
}));

const Heading = styled('h1')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  fontSize: 24,
  letterSpacing: '-0.03em',
  color: theme.maker.scale.teal['700'],
}));

const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: `${theme.maker.space.xs}px 0 0`,
  color: theme.maker.text.secondary,
}));

/** The buttons that end the card, at its right edge; the first is the way out. */
export const CardButtons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: theme.maker.space.md,
}));

export interface SmallCardProps {
  title: string;
  lead?: string;
  back: { href: string; label: string };
  /** Shows a list that needs more room than a form. */
  wide?: boolean;
  children: ReactNode;
}

/** A page with one small thing to fill in, drawn as the pop-ups are. */
export function SmallCard({ title, lead, back, wide, children }: SmallCardProps): JSX.Element {
  return (
    <Page>
      <BackTo {...back} />
      <Middle data-wide={wide || undefined}>
        <header>
          <Heading>{title}</Heading>
          {lead ? <Lead>{lead}</Lead> : null}
        </header>
        {children}
      </Middle>
    </Page>
  );
}
