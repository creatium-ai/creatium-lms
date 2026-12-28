'use client';

import { styled } from '@mui/material/styles';
import type { CertificateDetails } from '@open-lms/contracts';
import type { JSX } from 'react';

/** A light-background logo from the company's existing LMS brand, if configured. */
export interface CertificateBrand {
  picture?: string | null;
  primary?: string;
}

const dates = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
function Day({ iso }: { iso: string }): JSX.Element {
  return <time dateTime={iso}>{dates.format(new Date(iso))}</time>;
}

const Face = styled('article')(({ theme }) => {
  const { surface, scale, borderWidth, space, text } = theme.maker;
  return {
    display: 'grid',
    justifyItems: 'center',
    textAlign: 'center',
    ...theme.typography.body,
    color: text.secondary,
    background: surface.actionSecondary,
    border: `${borderWidth.selected}px solid ${scale.gold['400']}`,
    outline: `${borderWidth.default}px solid ${scale.gold['200']}`,
    outlineOffset: -space.xs,
    padding: space.xl,
    gap: space.sm,
    minWidth: 0,
    overflowWrap: 'anywhere',
    boxSizing: 'border-box',
    width: '100%',
    '& p,& h1,& dl,& dd': { margin: 0 },
    '& img': { maxWidth: '100%', height: theme.maker.controlHeight.lg, objectFit: 'contain' },
    '& h1': { ...theme.typography.eyebrow, color: text.primary },
    '& [data-course]': { ...theme.typography.sectionTitle, color: text.primary },
    '& [data-company]': { ...theme.typography.sectionHeader, color: text.primary },
    '& [data-name]': { ...theme.typography.display, color: surface.action },
    [theme.breakpoints.down('sm')]: {
      padding: space.lg,
      gap: space.xs,
      '& [data-name]': theme.typography.sectionTitle,
      '& [data-course]': theme.typography.sectionHeader,
    },
    '@media print': { breakInside: 'avoid', printColorAdjust: 'exact' },
  };
});

const Mark = styled('svg')(({ theme }) => ({
  width: theme.maker.controlHeight.lg * 2,
  [theme.breakpoints.down('sm')]: { width: theme.maker.controlHeight.sm * 2 },
  fill: 'none',
  stroke: theme.maker.scale.gold['500'],
  color: theme.maker.surface.action,
  '& circle': { fill: 'currentColor', stroke: 'none' },
  '& path': {
    stroke: theme.maker.text.onAction,
    strokeWidth: theme.maker.borderWidth.selected,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
}));

const Dates = styled('dl')(({ theme }) => ({
  display: 'flex',
  alignItems: 'start',
  justifyContent: 'center',
  flexWrap: 'wrap',
  gap: theme.maker.space.lg,
  paddingTop: theme.maker.space.md,
  borderTop: `${theme.maker.borderWidth.default}px solid ${theme.maker.scale.gold['400']}`,
  '& dt': theme.typography.label,
  '& dd': { ...theme.typography.body, color: theme.maker.text.primary },
  [theme.breakpoints.down('sm')]: { gap: theme.maker.space.sm },
}));

function Seal({ valid, primary }: { valid: boolean; primary?: string }) {
  return (
    <Mark viewBox="-52 -52 104 104" aria-hidden="true" style={{ color: primary }}>
      {Array.from({ length: 18 }, (_, i) => (
        <ellipse key={i} rx="50" ry="29" transform={`rotate(${i * 10})`} />
      ))}
      <circle r="25" />
      <path d={valid ? 'M-11 0l7 7 15-15' : 'M-8 0h16'} />
    </Mark>
  );
}

export function CertificateFace({
  award,
  brand,
}: {
  award: CertificateDetails;
  brand?: CertificateBrand;
}) {
  const color = brand?.primary;
  return (
    <Face aria-label="Certificate of completion">
      {brand?.picture ? <img alt="" src={brand.picture} /> : null}
      <p data-company="" dir="auto">
        {award.company}
      </p>
      <Seal valid={award.status === 'valid'} primary={color} />
      <h1>Certificate of completion</h1>
      <p data-name="" dir="auto" style={{ color }}>
        {award.recipient}
      </p>
      <p>completed the course</p>
      <p data-course="" dir="auto">
        {award.course}
      </p>
      <Dates>
        <div>
          <dt>Completed</dt>
          <dd>
            <Day iso={award.completedOn} />
          </dd>
        </div>
        <div>
          <dt>Expiration</dt>
          <dd>{award.expiresOn ? <Day iso={award.expiresOn} /> : 'Never'}</dd>
        </div>
      </Dates>
    </Face>
  );
}
