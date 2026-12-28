'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { WARNING } from '../../../../_brand/warning';
import { Card } from '../../../_ui/parts';
import { TouchButton } from '../../../_ui/TouchButton';
import { paleGold } from '../_outline/rows-styles';

/** One column, or two where there is something beside the main one and room for it. */
export const Columns = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  alignItems: 'start',
  gap: 24,
  minWidth: 0,
  [theme.breakpoints.up('md')]: {
    '&[data-both]': {
      // Two cards side by side are as tall as each other.
      alignItems: 'stretch',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: 'clamp(24px, 4vw, 56px)',
    },
    '&[data-outcomes]': {
      gridTemplateColumns: 'minmax(0, 1fr) minmax(280px, 37%)',
      gap: 'clamp(24px, 4vw, 56px)',
      '& > :first-child': { gridColumn: 2, gridRow: 1 },
      '& > :last-child': { gridColumn: 1, gridRow: 1 },
    },
  },
}));

export const Title = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  fontSize: 28,
  lineHeight: 1.2,
  letterSpacing: '-0.02em',
  [theme.breakpoints.down('md')]: { fontSize: 24 },
  [theme.breakpoints.down('sm')]: { fontSize: 18 },
}));

/** The title of a card, smaller than one that stands on the page. */
export const CardTitle = styled(Title)(({ theme }) => ({
  fontSize: 24,
  [theme.breakpoints.down('sm')]: { fontSize: 18 },
}));

const check = (theme: Theme): CSSObject => ({
  flex: 'none',
  display: 'grid',
  placeItems: 'center',
  width: 26,
  height: 26,
  borderRadius: '50%',
  background: paleGold(theme),
  color: theme.maker.scale.teal['700'],
});

/** A phone has its name on one line, the first few without lines between them, and a way to all. */
const phoneOutcomes: CSSObject = {
  padding: '16px 18px',
  borderRadius: 20,
  '& > h2': { maxWidth: 'none', fontSize: 18, lineHeight: 1.3 },
  '& > ul': { display: 'grid', gap: 10, marginTop: 12 },
  '& li': {
    alignItems: 'flex-start',
    gap: 10,
    padding: 0,
    border: 0,
    fontSize: 15,
    lineHeight: 1.4,
  },
  '& i': { width: 18, height: 18, marginTop: 1, '& > svg': { width: 11, height: 11 } },
};

/** Soft white over the page's picture, which still shows a little at the foot of it. */
export const Outcomes = styled('section')(({ theme }) => {
  const { scale, text } = theme.maker;
  const white = (share: number) =>
    `color-mix(in srgb, ${scale.paper.white} ${share}%, transparent)`;
  const thin = `1px solid color-mix(in srgb, ${scale.teal['700']} 10%, transparent)`;
  return {
    minWidth: 0,
    padding: '38px 36px 30px',
    border: `1px solid ${white(85)}`,
    borderRadius: 30,
    background: `linear-gradient(200deg, ${white(94)}, ${white(72)} 45%, ${white(30)})`,
    '& > h2': { maxWidth: '10.5em' },
    '& > ul': { margin: '22px 0 0', padding: 0, listStyle: 'none' },
    '& li': {
      ...theme.typography.body,
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      padding: '15px 0',
      borderTop: thin,
      color: text.primary,
      fontSize: 17,
      lineHeight: 1.4,
      overflowWrap: 'anywhere',
      '& > span': { minWidth: 0 },
    },
    '& li[data-more]': { display: 'none' },
    '& i': check(theme),
    [theme.breakpoints.down('md')]: {
      padding: '26px 22px 12px',
      borderRadius: 24,
      '& > ul': { marginTop: 14 },
      '& li': { padding: '13px 0', fontSize: 16 },
    },
    [theme.breakpoints.down('sm')]: phoneOutcomes,
  };
});

/** Shows the outcomes that the card leaves out at first. */
export const ShowAll = styled('button')(({ theme }) => ({
  ...theme.typography.buttonMd,
  display: 'block',
  minHeight: 44,
  // Under the words, not under the check marks.
  margin: '0 0 -14px 40px',
  [theme.breakpoints.down('sm')]: { marginLeft: 28 },
  padding: 0,
  border: 0,
  borderRadius: theme.maker.corner.controlSm,
  background: 'none',
  color: theme.maker.text.link,
  fontSize: 14,
  cursor: 'pointer',
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: -4 },
}));

/** No card of its own. Beside the outcomes, its heading stands on the same line as theirs. */
export const CurriculumPart = styled('div')(({ theme }) => ({
  minWidth: 0,
  [theme.breakpoints.up('md')]: { '[data-outcomes] > &': { paddingTop: 38 } },
}));

export const PanelCard = styled(Card)(({ theme }) => ({
  padding: '28px 32px',
  borderRadius: 26,
  [theme.breakpoints.down('sm')]: { padding: '20px 18px', borderRadius: 22 },
}));

/** The heading, with one way to change what is under it. */
export const Head = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0 16px',
  marginBottom: 10,
  '& > a': { marginBlock: -10 },
  [theme.breakpoints.down('sm')]: { marginBottom: 4, '& > a': { fontSize: 14 } },
}));

/**
 * The ways to change it, at the end of the heading's line. Two of them are too long for that on a
 * phone, so there they have the line under it.
 */
export const Ways = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '0 28px',
  marginBlock: -10,
  [theme.breakpoints.down('sm')]: {
    '& > a, & > button': { fontSize: 13 },
    '&:has(> button)': {
      flexBasis: '100%',
      columnGap: 12,
      marginBlock: 0,
      '& > a': { marginInlineStart: 'auto' },
    },
  },
}));

export const Files = styled('div')({ display: 'flex', flexWrap: 'wrap', gap: '0 24px' });

export const Stack = styled('div')({ display: 'grid', gap: 24, minWidth: 0 });

/** What a course is about, in full. */
export const About = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  margin: '0 0 18px',
  color: theme.maker.text.secondary,
  lineHeight: 1.55,
  whiteSpace: 'pre-line',
  [theme.breakpoints.down('sm')]: { margin: '0 0 10px', fontSize: 14, lineHeight: 1.45 },
  overflowWrap: 'anywhere',
}));

/** Words alone, in line with the row above it on a phone. */
export const TextButton = styled(TouchButton)({ '&&': { paddingInline: 0 } });

/** As dark as the "Edit details" link beside it. */
export const CopyButton = styled(TextButton)(({ theme }) => ({
  '&&:not(:disabled)': { color: theme.maker.text.link },
}));

/** The same in brown: it cannot be undone. */
export const DeleteButton = styled(TextButton)({
  '&&:not(:disabled)': { color: WARNING.strong },
});

export const Changes = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px 16px',
  marginTop: 14,
});
