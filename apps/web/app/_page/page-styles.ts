'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { beside } from './beside';
import { lineLooks } from './line-look';
import { CORNER, fold, lead, note, sized, table } from './part-styles';
import { wordMarks } from './word-colors';

const BORDER_BOX = 'border-box';
/** Under a paragraph. A company can choose more of it, and larger words: see `LearnerLayoutScope`. */
const UNDER = '0 0 var(--lesson-gap, 1em)';

const media: CSSObject = {
  display: 'block',
  boxSizing: BORDER_BOX,
  width: '100%',
  aspectRatio: '16 / 9',
  border: 0,
  borderRadius: CORNER,
};

const lists: CSSObject = {
  '& ul, & ol': { margin: UNDER, paddingInlineStart: '1.5em' },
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
    // Under what stays over the page, when a link leads to it.
    scrollMarginTop: 96,
    textWrap: 'balance',
  },
  '& h2': { fontSize: sized(26), [theme.breakpoints.down('sm')]: { fontSize: sized(23) } },
  '& h3': { fontSize: sized(20), [theme.breakpoints.down('sm')]: { fontSize: sized(19) } },
});

/** How a page reads, for its learner and while it is written. */
export const pageText = (theme: Theme): CSSObject => ({
  ...theme.typography.body,
  fontSize: sized(17),
  lineHeight: 'calc(1.65 * var(--lesson-room, 1))',
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
  ...lists,
  ...headings(theme),
  '& p': { margin: UNDER },
  '& math': { fontSize: '1.15em', maxWidth: '100%', overflowX: 'auto', overflowY: 'hidden' },
  '& mtable[columnalign="right left"] mtd:first-child': { textAlign: 'right' },
  '& mtable[columnalign="right left"] mtd:last-child': { textAlign: 'left' },
  '& strong': { fontWeight: 600 },
  ...wordMarks(theme),
  ...lineLooks(theme),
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
  '& :is(.tableWrapper, [data-table])': table(theme),
  '& :is(details, [data-type="details"])': fold(theme),
  '& hr': {
    margin: '2em 0',
    border: 0,
    borderTop: `1px solid ${theme.maker.border.default}`,
  },
  '& > :first-child': { marginTop: 0 },
  '& > :last-child': { marginBottom: 0 },
});

export const PageText = styled('div')(({ theme }) => ({ ...pageText(theme), ...beside(theme) }));

/** A picture, a video or an embed, with the same room above and under it. */
export const Figure = styled('figure')({ margin: '1.5em 0' });

/** The package of the lesson. It has headings and buttons of its own. */
export const Packaged = styled('div')({ margin: '1.5em 0' });

export const Picture = styled('img')(({ theme }) => ({
  display: 'block',
  maxWidth: '100%',
  height: 'auto',
  marginInline: 'auto',
  boxSizing: BORDER_BOX,
  border: `1px solid var(--line, ${theme.maker.border.default})`,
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
  fontSize: sized(14),
  marginTop: 12,
  textAlign: 'center',
  color: theme.maker.text.secondary,
}));

/** A link in the look of a button, in the main color of whoever shows the page. */
export const GoTo = styled('a')(({ theme }) => ({
  ...theme.typography.buttonMd,
  boxSizing: BORDER_BOX,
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

/** Another site. It never fills a phone, so there is always page left to scroll by. */
export const Site = styled('iframe')(({ theme }) => ({
  ...media,
  aspectRatio: 'auto',
  height: 'min(440px, 75dvh)',
  border: `1px solid ${theme.maker.border.default}`,
  background: theme.maker.surface.card,
  '&[data-height="small"]': { height: 260 },
  '&[data-height="tall"]': { height: 'min(720px, 80dvh)' },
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
