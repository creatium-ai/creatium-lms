'use client';

import { styled } from '@mui/material/styles';
import type { StaticImageData } from 'next/image';
import type { JSX, ReactNode } from 'react';
import picture from './photos/home.webp';

const { src } = picture as StaticImageData;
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
    gap: 8,
    minHeight: 256,
    padding: '32px 44px',
    borderRadius: 28,
    backgroundImage: `linear-gradient(90deg, ${paper(page, 95)}, ${paper(page, 74)} 38%, ${paper(page, 0)} 68%), url("${src}")`,
    backgroundPosition: '0 0, 60% 47%',
    backgroundSize: 'cover',
    [theme.breakpoints.down('md')]: {
      alignContent: 'start',
      minHeight: 296,
      padding: '18px 20px',
      borderRadius: 24,
      backgroundImage: `linear-gradient(${page} 38%, ${paper(page, 0)} 66%), url("${src}")`,
      backgroundPosition: '0 0, 84% 100%',
      backgroundRepeat: 'no-repeat',
      backgroundSize: 'cover, auto 66%',
    },
  };
});

const Greeting = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  overflowWrap: 'anywhere',
  color: theme.maker.scale.teal['700'],
  [theme.breakpoints.down('md')]: { fontSize: 24 },
}));

const Lead = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: '0 0 14px',
  color: theme.maker.text.primary,
  [theme.breakpoints.down('md')]: { ...theme.typography.bodySm, marginBottom: 6 },
}));

export interface HomeBannerProps {
  title: string;
  lead: string;
  action: ReactNode;
}

/** The top of Home: a greeting over a picture, and the one thing people come here to do. */
export function HomeBanner({ title, lead, action }: HomeBannerProps): JSX.Element {
  return (
    <Band>
      <Greeting data-page-title="">{title}</Greeting>
      <Lead>{lead}</Lead>
      {action}
    </Band>
  );
}
