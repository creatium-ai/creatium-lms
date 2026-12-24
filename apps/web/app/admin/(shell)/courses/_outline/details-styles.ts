'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { ActionLink, Card } from '../../../_ui/parts';
import { desk, pictureHeight } from './desk';
import { line, SIDE } from './outline-styles';

export const Details = styled(Card)({
  gridArea: 'details',
  display: 'flex',
  flexDirection: 'column',
  borderRadius: 20,
});

/** The picture fades into the card, so nothing cuts the card in two. */
export const Cover = styled('img')(({ theme }) => ({
  display: 'block',
  width: '100%',
  aspectRatio: '16 / 10',
  objectFit: 'cover',
  maskImage: 'linear-gradient(#000 58%, transparent)',
  [desk(theme)]: { maxHeight: pictureHeight(theme) },
  [theme.breakpoints.down('md')]: { maxHeight: 240 },
  [SHORT_SCREEN]: { maxHeight: 150 },
}));

export const About = styled('div')({
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  minWidth: 0,
  padding: `10px ${SIDE}px ${SIDE}px`,
  overflowWrap: 'anywhere',
});

export const Name = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: '0 0 6px',
  color: theme.maker.scale.teal['700'],
}));

export const Text = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  fontSize: 14.5,
  lineHeight: 1.45,
  whiteSpace: 'pre-line',
}));

export const Category = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  alignSelf: 'start',
  padding: '4px 12px',
  color: theme.maker.text.onAction,
  background: theme.maker.surface.action,
  borderRadius: 999,
  fontWeight: theme.typography.fontWeightMedium,
}));

export const Rows = styled('dl')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  fontSize: 14.5,
  '& > div': {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 12,
    padding: '11px 0',
    borderTop: line(theme),
  },
  '& dt': { flex: 'none', color: theme.maker.text.secondary },
  '& dd': {
    margin: 0,
    color: theme.maker.text.primary,
    fontWeight: theme.typography.fontWeightMedium,
    textAlign: 'right',
  },
}));

/** Side by side where they fit, each as wide as the others. */
export const Actions = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 10,
  '& > *': { flex: '1 1 118px', justifyContent: 'center', whiteSpace: 'nowrap' },
});

/** Keeps "Edit details" at the foot of the card, however tall the curriculum makes it. */
export const Edit = styled('div')({ marginTop: 'auto', marginBottom: -10 });

const editLook = (theme: Theme): CSSObject => ({
  color: theme.maker.text.link,
  textDecoration: 'none',
  '&:hover': { textDecoration: 'underline' },
});

export const EditLink = styled(ActionLink)(({ theme }) => editLook(theme));

export const EditButton = styled('button')(({ theme }) => ({
  ...theme.typography.buttonMd,
  minHeight: 44,
  padding: 0,
  background: 'none',
  border: 0,
  borderRadius: theme.maker.corner.controlSm,
  cursor: 'pointer',
  ...editLook(theme),
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));
