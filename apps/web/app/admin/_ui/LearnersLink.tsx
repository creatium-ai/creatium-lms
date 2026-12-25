'use client';

import { styled } from '@mui/material/styles';
import { CopyButton, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { HOME_COPY, linkNotCopied } from './home-copy';

const Strip = styled('section')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.sm}px ${theme.maker.space.md}px`,
  minWidth: 0,
  padding: '14px 16px 14px 22px',
  border: `1px solid ${theme.maker.additive.card.edge}`,
  borderRadius: theme.maker.additive.card.corner,
  background: theme.maker.surface.card,
}));

const Words = styled('div')({ flex: '1 1 220px', minWidth: 0 });

const Label = styled('h2')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

const Address = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.scale.teal['700'],
  fontWeight: theme.typography.fontWeightMedium,
}));

/** The address of the learner pages, to copy into a message. */
export function LearnersLink({ link }: { link: string }): JSX.Element {
  const [refused, setRefused] = useState(false);
  return (
    <div>
      <Strip aria-label={HOME_COPY.learnersLink}>
        <Words>
          <Label>{HOME_COPY.learnersLink}</Label>
          <Address>{link.replace(/^https?:\/\//, '')}</Address>
        </Words>
        <CopyButton
          text={link}
          label={HOME_COPY.copyLink}
          onCopied={() => setRefused(false)}
          onError={() => setRefused(true)}
        />
      </Strip>
      <div role="alert">
        {refused ? <Notice tone="warning">{linkNotCopied(link)}</Notice> : null}
      </div>
    </div>
  );
}
