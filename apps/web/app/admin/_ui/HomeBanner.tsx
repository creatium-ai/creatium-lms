'use client';

import { styled } from '@mui/material/styles';
import { Notice } from '@open-lms/maker-ui';
import type { StaticImageData } from 'next/image';
import { useState, type CSSProperties, type JSX, type ReactNode } from 'react';
import { PhoneApp } from '../../_phone/PhoneApp';
import { ChangePicture, onPicture } from '../_brand/ChangePicture';
import { useSavePicture } from '../_brand/use-save-picture';
import { HOME_COPY } from './home-copy';
import { LearnersLink } from './LearnersLink';
import picture from './photos/home.webp';

const STANDARD = (picture as StaticImageData).src;
/** The page's own color over the picture, so the words are read on paper and not on a photo. */
const paper = (color: string, share: number): string =>
  `color-mix(in srgb, ${color} ${share}%, transparent)`;

const Band = styled('header')(({ theme }) => {
  const { page } = theme.maker.surface;
  return {
    position: 'relative',
    display: 'grid',
    alignContent: 'center',
    justifyItems: 'start',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: 8,
    minHeight: 256,
    padding: '32px 44px',
    borderRadius: 28,
    isolation: 'isolate',
    '&::before': {
      content: '""',
      position: 'absolute',
      zIndex: -1,
      inset: 0,
      borderRadius: 'inherit',
      pointerEvents: 'none',
      backgroundImage: `linear-gradient(90deg, ${paper(page, 95)}, ${paper(page, 74)} 38%, ${paper(page, 0)} 68%), var(--home-photo)`,
      backgroundPosition: '0 0, 60% 47%',
      backgroundSize: 'cover',
    },
    '&[data-link]': { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
    [theme.breakpoints.down('md')]: {
      alignContent: 'start',
      minHeight: 296,
      padding: '18px 20px',
      borderRadius: 24,
      '&::before': {
        backgroundImage: `linear-gradient(${page} 38%, ${paper(page, 0)} 66%), var(--home-photo)`,
        backgroundPosition: '0 0, 84% 100%',
        backgroundRepeat: 'no-repeat',
        backgroundSize: 'cover, auto 66%',
      },
      // A picture of their own may be upright, and still fills the banner.
      '&[data-own]::before': { backgroundSize: 'cover, cover' },
    },
  };
});

const Greeting = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.scale.teal['700'],
  [theme.breakpoints.down('md')]: { fontSize: 28 },
}));

const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: '0 0 14px',
  color: theme.maker.text.primary,
  [theme.breakpoints.down('md')]: { ...theme.typography.bodySm, marginBottom: 6 },
}));

/** On the picture, and never over the words: beside them, or under them on a phone. */
const Corner = styled('div')(({ theme }) => ({
  position: 'absolute',
  top: 16,
  right: 16,
  display: 'flex',
  gap: 8,
  [theme.breakpoints.down('md')]: { top: 'auto', bottom: 14, right: 14 },
}));

/** Nobody scans the screen of the phone they hold. */
const Phone = styled(PhoneApp)(({ theme }) => ({
  ...onPicture(theme),
  [theme.breakpoints.down('sm')]: { display: 'none' },
  // A phone on its side is as wide as a small computer, but not as high.
  '@media (pointer: coarse) and (height < 500px)': { display: 'none' },
}));

const Problem = styled('div')({ marginTop: 12 });

export interface HomeBannerProps {
  title: string;
  lead: string;
  action: ReactNode;
  learnersLink?: string | null;
  phoneCode?: ReactNode;
  /** The organisation's own picture. Null: the standard one. */
  photo?: string | null;
  /** Whether this person may change it. */
  canChange?: boolean;
}

/** Saved from here the picture shows at once; a fresh page brings the same one. */
function usePhoto(photo: string | null) {
  const [saved, setSaved] = useState<{ over: string | null; own: string | null } | null>(null);
  const saving = useSavePicture('adminHome', (brand) =>
    setSaved({ over: photo, own: brand.adminHome }),
  );
  return { ...saving, own: saved?.over === photo ? saved.own : photo };
}

/** The top of Home: a greeting over a picture with the learner address just below it. */
export function HomeBanner(props: HomeBannerProps): JSX.Element {
  const { title, lead, action, photo = null, canChange = false } = props;
  const { own, busy, problem, save } = usePhoto(photo);
  const style = { '--home-photo': `url("${own ?? STANDARD}")` } as CSSProperties;
  return (
    <div>
      <Band
        style={style}
        data-home-banner
        data-link={props.learnersLink ? '' : undefined}
        data-own={own !== null || undefined}
      >
        <Greeting data-page-title="">{title}</Greeting>
        <Lead>{lead}</Lead>
        {action}
        <Corner>
          {props.phoneCode ? <Phone>{props.phoneCode}</Phone> : null}
          {canChange ? (
            <ChangePicture label={HOME_COPY.changePicture} busy={busy} onFile={save} />
          ) : null}
        </Corner>
      </Band>
      {props.learnersLink ? <LearnersLink link={props.learnersLink} /> : null}
      <Problem role="alert" hidden={problem === null}>
        {problem === null ? null : <Notice tone="warning">{problem}</Notice>}
      </Problem>
    </div>
  );
}
