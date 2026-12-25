'use client';

import { styled } from '@mui/material/styles';
import { CopyButton, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { HOME_COPY, linkNotCopied } from './home-copy';

const LinkArea = styled('section')(({ theme }) => ({
  width: 'min(100%, 400px)',
  marginTop: 14,
  paddingTop: 14,
  borderTop: `1px solid ${theme.maker.border.default}`,
  [theme.breakpoints.down('md')]: { marginTop: 8, paddingTop: 10 },
}));

const Strip = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  flexWrap: 'wrap',
  '& > button': { minHeight: 44, flexShrink: 0 },
});

const Words = styled('div')({ flex: '1 1 126px', minWidth: 0 });

const Label = styled('h2')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

const Address = styled('a')(({ theme }) => ({
  ...theme.typography.bodySm,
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
          <Address
            href={LEARNER_HOME}
            target="_blank"
            rel="noopener noreferrer"
            title={HOME_COPY.openLearners}
          >
            {link.replace(/^https?:\/\//, '')}
          </Address>
        </Words>
        <CopyButton
          variant="tertiary"
          edge="end"
          text={link}
          label={HOME_COPY.copyLink}
          onCopied={() => setRefused(false)}
          onError={() => setRefused(true)}
        />
      </Strip>
      <div role="alert">
        {refused ? <Notice tone="warning">{linkNotCopied(link)}</Notice> : null}
      </div>
    </LinkArea>
  );
}
