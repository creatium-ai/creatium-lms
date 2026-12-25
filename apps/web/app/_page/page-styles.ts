'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';

const CORNER = 16;
/** Set by the learner's frame. The admin area has the brand's own tone. */
const lead = (theme: Theme): string => `var(--teal, ${theme.maker.scale.teal['700']})`;

const BULB = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M8.500 15c-1.700-1.200-2.500-2.900-2.500-5a6 6 0 0 1 12 0c0 2.100-.8 3.800-2.500 5z"/></svg>',
)}") center / contain no-repeat`;

const media: CSSObject = {
  display: 'block',
  boxSizing: 'border-box',
  width: '100%',
  aspectRatio: '16 / 9',
  border: 0,
  borderRadius: CORNER,
};

const lists: CSSObject = {
  '& ul, & ol': { margin: '0 0 1em', paddingInlineStart: '1.5em' },
  '& li': { margin: '0 0 0.35em' },
  '& li > p': { margin: 0 },
  '& li > :is(ul, ol)': { margin: '0.35em 0 0' },
  '& ul': { listStyle: 'disc' },
  '& ul ul': { listStyle: 'circle' },
  '& ol': { listStyle: 'decimal' },
  '& ol ol': { listStyle: 'lower-alpha' },
};

const headings = (theme: Theme): CSSObject => ({
  '& :is(h2, h3)': {
    margin: '1.5em 0 0.5em',
    fontWeight: 500,
    letterSpacing: '-0.02em',
    lineHeight: 1.25,
    color: lead(theme),
    textWrap: 'balance',
  },
  '& h2': { fontSize: 26, [theme.breakpoints.down('sm')]: { fontSize: 23 } },
  '& h3': { fontSize: 20, [theme.breakpoints.down('sm')]: { fontSize: 19 } },
});

/** The words in gold's own light tint, or in white's where a theme has no gold. */
const goldOf = (percent: number, theme: Theme): string =>
  `color-mix(in srgb, var(--gold, ${theme.maker.scale.gold['400']}) ${percent}%, transparent)`;

const note = (theme: Theme): CSSObject => ({
  position: 'relative',
  margin: '0 0 1em',
  paddingBlock: 16,
  paddingInline: '54px 20px',
  border: `1px solid ${goldOf(60, theme)}`,
  borderRadius: CORNER,
  background: goldOf(12, theme),
  // The bulb is only a sign. What it stands for is in the words.
  '&::before': {
    content: '""',
    position: 'absolute',
    insetInlineStart: 19,
    top: 19,
    width: 22,
    height: 22,
    background: lead(theme),
    mask: BULB,
  },
  '& > :last-child': { marginBottom: 0 },
});

/** How a page reads, for its learner and while it is written. */
export const pageText = (theme: Theme): CSSObject => ({
  ...theme.typography.body,
  fontSize: 17,
  lineHeight: 1.65,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
  ...lists,
  ...headings(theme),
  '& p': { margin: '0 0 1em' },
  '& strong': { fontWeight: 600 },
  '& a': { color: lead(theme), textDecoration: 'underline', textUnderlineOffset: 3 },
  '& a:focus-visible': {
    outline: `2px solid ${theme.maker.border.focused}`,
    outlineOffset: 2,
    borderRadius: 2,
  },
  '& blockquote': {
    margin: '0 0 1em',
    paddingInlineStart: 20,
    borderInlineStart: `3px solid ${theme.maker.scale.gold['400']}`,
    color: theme.maker.text.secondary,
  },
  '& aside': note(theme),
  '& hr': {
    margin: '2em 0',
    border: 0,
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
  '& > :first-child': { marginTop: 0 },
  '& > :last-child': { marginBottom: 0 },
});

export const PageText = styled('div')(({ theme }) => pageText(theme));

/** A picture or a video, with the same room above and under it. */
export const Figure = styled('figure')({ margin: '1.5em 0' });

export const Picture = styled('img')(({ theme }) => ({
  display: 'block',
  maxWidth: '100%',
  height: 'auto',
  marginInline: 'auto',
  borderRadius: CORNER,
  '&[data-size="small"]': { maxWidth: '40%' },
  '&[data-size="medium"]': { maxWidth: '70%' },
  [theme.breakpoints.down('sm')]: {
    '&[data-size="small"]': { maxWidth: '60%' },
    '&[data-size="medium"]': { maxWidth: '85%' },
  },
}));

export const Caption = styled('figcaption')(({ theme }) => ({
  ...theme.typography.bodySm,
  marginTop: 12,
  textAlign: 'center',
  color: theme.maker.text.secondary,
}));

/** A link in the look of a button, in the main color of whoever shows the page. */
export const GoTo = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 48,
  maxWidth: '100%',
  padding: '10px 26px',
  borderRadius: 10,
  fontSize: 16,
  textAlign: 'center',
  // Over the look of a link among words.
  '&&&': {
    background: `var(--fill, ${lead(theme)})`,
    color: `var(--on-fill, var(--on-teal, ${theme.maker.text.onAction}))`,
    textDecoration: 'none',
  },
  '&&&:hover': { textDecoration: 'underline' },
  [theme.breakpoints.down('sm')]: { width: '100%' },
}));

export const Frame = styled('iframe')(({ theme }) => ({
  ...media,
  background: theme.maker.scale.ink['900'],
  // A press on it chooses the video, so it can be taken out.
  '&[data-still]': { pointerEvents: 'none' },
}));

export const File = styled('video')(({ theme }) => ({
  ...media,
  background: theme.maker.scale.ink['900'],
}));

export const NoVideo = styled('span')(({ theme }) => ({
  ...media,
  ...theme.typography.bodySm,
  display: 'grid',
  placeItems: 'center',
  border: `1px solid ${theme.maker.border.default}`,
  color: theme.maker.text.secondary,
}));

export const Elsewhere = styled('figcaption')(({ theme }) => ({
  ...theme.typography.bodySm,
  marginTop: theme.maker.space.xs,
}));
