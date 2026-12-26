'use client';

import { styled } from '@mui/material/styles';
import { CopyButton, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { HOME_COPY, linkNotCopied } from './home-copy';

const openDashboard = {
  href: LEARNER_HOME,
  target: '_blank',
  rel: 'noopener noreferrer',
  title: HOME_COPY.openLearners,
};

const LinkArea = styled('section')(({ theme }) => ({
  background: theme.maker.surface.card,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: '0 0 28px 28px',
  padding: '10px 43px',
  [theme.breakpoints.down('md')]: { padding: '14px 19px', borderRadius: '0 0 24px 24px' },
}));

const Strip = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '10px 20px',
  flexWrap: 'wrap',
});

const Actions = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
  '& > button': { minHeight: 44, flexShrink: 0 },
});

const Words = styled('div')({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: '4px 16px',
  flex: '1 1 340px',
  minWidth: 0,
});

const Open = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  minHeight: 44,
  paddingInline: 16,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: theme.maker.corner.controlMd,
  background: theme.maker.surface.card,
  color: theme.maker.scale.teal['700'],
  textDecoration: 'none',
  '&:hover': { borderColor: 'currentColor' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

const Label = styled('h2')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  fontWeight: theme.typography.fontWeightMedium,
  color: theme.maker.scale.teal['700'],
}));

const Address = styled('a')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: '1 1 160px',
  minWidth: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.scale.teal['700'],
  fontWeight: theme.typography.fontWeightMedium,
  textDecoration: 'underline',
  textUnderlineOffset: '3px',
  textDecorationColor: 'color-mix(in srgb, currentColor 35%, transparent)',
  '&:hover': { textDecorationColor: 'currentColor' },
}));

/**
 * The address of the learner pages, to copy into a message or to open. It opens the learner home
 * itself: at the address of a company, an admin would come back to the admin.
 */
export function LearnersLink({ link }: { link: string }): JSX.Element {
  const [refused, setRefused] = useState(false);
  return (
    <LinkArea aria-label={HOME_COPY.learnersLink}>
      <Strip>
        <Words>
          <Label>{HOME_COPY.learnersLink}</Label>
          <Address {...openDashboard}>{link.replace(/^https?:\/\//, '')}</Address>
        </Words>
        <Actions>
          <Open {...openDashboard}>
            {HOME_COPY.openLink}
            <span aria-hidden="true">↗</span>
          </Open>
          <CopyButton
            variant="tertiary"
            edge="end"
            text={link}
            label={HOME_COPY.copyLink}
            onCopied={() => setRefused(false)}
            onError={() => setRefused(true)}
          />
        </Actions>
      </Strip>
      <div role="alert">
        {refused ? <Notice tone="warning">{linkNotCopied(link)}</Notice> : null}
      </div>
    </LinkArea>
  );
}
