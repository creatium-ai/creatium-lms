'use client';

import { styled } from '@mui/material/styles';
import { CopyButton, Notice } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import { PHONE_COPY } from '../../_phone/copy';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { HOME_COPY, linkNotCopied } from './home-copy';

const openDashboard = {
  href: LEARNER_HOME,
  target: '_blank',
  rel: 'noopener noreferrer',
  title: HOME_COPY.openLearners,
};

const LinkArea = styled('section')(({ theme }) => ({
  minWidth: 0,
  overflowWrap: 'anywhere',
  background: `linear-gradient(${theme.maker.surface.card}, transparent)`,
  padding: theme.spacing(4, 11, 8),
  [theme.breakpoints.down('md')]: { padding: theme.spacing(4, 5, 7) },
}));

const Strip = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: theme.spacing(5),
  [theme.breakpoints.down('md')]: {
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gap: theme.maker.space.xs,
    '& > h2': { gridColumn: '1 / -1' },
  },
}));

const Box = styled('div')(({ theme: { maker, breakpoints } }) => ({
  display: 'flex',
  alignItems: 'center',
  minWidth: 0,
  height: maker.controlHeight.input,
  border: `${maker.borderWidth.default}px solid ${maker.border.default}`,
  borderRadius: maker.corner.controlMd,
  background: maker.surface.card,
  '& > button': {
    height: '100%',
    borderRadius: `0 ${maker.corner.controlMd}px ${maker.corner.controlMd}px 0`,
    borderInlineStart: `${maker.borderWidth.default}px solid ${maker.border.default}`,
    color: maker.scale.teal['700'],
    // Reserve the same space for the check and "Copied".
    width: maker.controlHeight.lg * 2,
    paddingInline: maker.space.xs,
  },
  // On a phone the icon alone, so more of the address fits. The button keeps its name.
  [breakpoints.down('sm')]: {
    '& > button': { width: maker.controlHeight.input, flexShrink: 0 },
    '& > button > span': { display: 'none' },
  },
}));

const Open = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.maker.space.xs,
  minHeight: theme.maker.controlHeight.input,
  paddingInline: theme.maker.controlPaddingX.md,
  border: `${theme.maker.borderWidth.default}px solid ${theme.maker.border.default}`,
  borderRadius: theme.maker.corner.controlMd,
  background: theme.maker.surface.card,
  color: theme.maker.scale.teal['700'],
  textDecoration: 'none',
  '&:hover': { borderColor: 'currentColor' },
  '&:focus-visible': {
    outline: `${theme.maker.focusRing.width}px solid ${theme.maker.border.focused}`,
    outlineOffset: theme.maker.focusRing.offset,
    boxShadow: theme.maker.ring.focused,
  },
}));

const Label = styled('h2')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  fontWeight: theme.typography.fontWeightMedium,
  color: theme.maker.scale.teal['700'],
}));

const Address = styled('a')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: 1,
  minWidth: 0,
  marginInline: theme.maker.space.md,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  color: theme.maker.text.primary,
  textDecoration: 'none',
  '&:hover': { textDecoration: 'underline' },
  '&:focus-visible': {
    outline: `${theme.maker.focusRing.width}px solid ${theme.maker.border.focused}`,
    outlineOffset: theme.maker.focusRing.offset,
    boxShadow: theme.maker.ring.focused,
  },
  [theme.breakpoints.down('sm')]: { marginInline: theme.maker.space.xs },
}));

/** For a poster or a slide, and for the admin's own phone. A phone has no use for it. */
const Phone = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(4),
  marginTop: theme.spacing(4),
  '& p': {
    ...theme.typography.bodySm,
    margin: 0,
    color: theme.maker.text.secondary,
  },
  [theme.breakpoints.down('md')]: { display: 'none' },
}));

/**
 * The address of the learner pages, to copy into a message or to open. It opens the learner home
 * itself: at the address of a company, an admin would come back to the admin.
 */
export function LearnersLink(props: { link: string; phoneCode?: ReactNode }): JSX.Element {
  const { link, phoneCode } = props;
  const [refused, setRefused] = useState(false);
  return (
    <LinkArea aria-label={HOME_COPY.learnersLink}>
      <Strip>
        <Label>{HOME_COPY.learnersLink}</Label>
        <Box>
          <Address {...openDashboard} title={link}>
            {link.replace(/^https?:\/\//, '')}
          </Address>
          <CopyButton
            variant="tertiary"
            text={link}
            label="Copy"
            aria-label={HOME_COPY.copyLink}
            onCopied={() => setRefused(false)}
            onError={() => setRefused(true)}
          />
        </Box>
        <Open {...openDashboard}>
          {HOME_COPY.openLink}
          <span aria-hidden="true">↗</span>
        </Open>
      </Strip>
      {phoneCode ? (
        <Phone>
          {phoneCode}
          <div>
            <Label as="h3">{PHONE_COPY.title}</Label>
            <p>{PHONE_COPY.how}</p>
          </div>
        </Phone>
      ) : null}
      <div role="alert">
        {refused ? <Notice tone="warning">{linkNotCopied(link)}</Notice> : null}
      </div>
    </LinkArea>
  );
}
