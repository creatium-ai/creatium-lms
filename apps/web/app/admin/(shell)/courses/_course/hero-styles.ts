'use client';

import { styled } from '@mui/material/styles';
import { IconButton, SHORT_SCREEN } from '@open-lms/maker-ui';
import { ShellLink } from '../../../_ui/parts';

export const Hero = styled('section')(({ theme }) => ({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  minWidth: 0,
  minHeight: 390,
  [SHORT_SCREEN]: { minHeight: 240 },
  [theme.breakpoints.down('md')]: { display: 'block', minHeight: 0 },
}));

/** Its left side fades out, so the page itself is behind the words. */
export const Picture = styled('img')(({ theme }) => ({
  position: 'absolute',
  insetBlock: 0,
  right: 0,
  width: '70%',
  height: '100%',
  objectFit: 'cover',
  objectPosition: '50% 40%',
  borderRadius: '0 30px 30px 0',
  maskImage:
    'linear-gradient(90deg, transparent 3%, rgb(0 0 0 / 0.2) 20%, rgb(0 0 0 / 0.8) 38%, #000 52%)',
  [theme.breakpoints.down('md')]: {
    position: 'static',
    display: 'block',
    width: '100%',
    height: 'clamp(150px, 54vw, 280px)',
    borderRadius: 24,
    maskImage: 'none',
  },
  [theme.breakpoints.down('sm')]: { height: 148, borderRadius: 20 },
}));

export const Words = styled('div')(({ theme }) => ({
  position: 'relative',
  width: 'min(450px, 42%)',
  minWidth: 0,
  paddingBlock: 20,
  overflowWrap: 'anywhere',
  [theme.breakpoints.down('md')]: { width: 'auto', padding: '20px 0 0' },
  [theme.breakpoints.down('sm')]: { paddingTop: 14 },
}));

export const Name = styled('h1')(({ theme }) => ({
  ...theme.typography.pageTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
  fontSize: 'clamp(34px, 4vw, 58px)',
  lineHeight: 1.05,
  letterSpacing: '-0.03em',
  textWrap: 'balance',
  '&[data-size="long"]': { fontSize: 'clamp(30px, 3.2vw, 46px)' },
  '&[data-size="longest"]': { fontSize: 'clamp(24px, 2.2vw, 32px)', lineHeight: 1.15 },
  [SHORT_SCREEN]: { '&&': { fontSize: 28 } },
  [theme.breakpoints.down('md')]: { '&&': { fontSize: 32, lineHeight: 1.1 } },
  [theme.breakpoints.down('sm')]: {
    '&&': { fontSize: 28, lineHeight: 1.2, letterSpacing: '-0.02em' },
  },
}));

/** The start of what it is about. All of it is under Details, also on a phone, which has none here. */
export const About = styled('p')(({ theme }) => ({
  ...theme.typography.body,
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 3,
  maxWidth: '36ch',
  margin: '18px 0 0',
  overflow: 'hidden',
  color: theme.maker.text.secondary,
  fontSize: 18,
  lineHeight: 1.55,
  [SHORT_SCREEN]: { display: 'none' },
  [theme.breakpoints.down('md')]: { display: 'none' },
}));

export const Actions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  marginTop: 30,
  // A row of buttons can reach a little past the words: the picture is still faint there.
  marginRight: -24,
  '& > button, & > a': { height: theme.maker.controlHeight.input },
  '& > button:not([aria-haspopup="menu"]), & > a': {
    paddingInline: theme.maker.controlPaddingX.md,
    fontSize: theme.typography.buttonMd.fontSize,
  },
  // Keep the copied check and the More glyph.
  '& > button:not([aria-haspopup="menu"]):not([data-copied]) svg': { display: 'none' },
  [SHORT_SCREEN]: { marginTop: theme.maker.space.md },
  [theme.breakpoints.down('md')]: { marginTop: theme.maker.space.md, marginRight: 0 },
  [theme.breakpoints.down('sm')]: {
    gap: theme.maker.space.xs,
    marginTop: theme.maker.space.sm,
    '& > button:not([aria-haspopup="menu"]), & > a': {
      paddingInline: theme.maker.space.xs,
      flex: '1 1 auto',
    },
  },
}));

export const More = styled(IconButton)(({ theme }) => ({
  width: theme.maker.controlHeight.input,
  flex: 'none',
  background: theme.maker.surface.card,
  borderColor: theme.maker.border.default,
  color: theme.maker.scale.teal['700'],
  '& [data-icon="more"]': { transform: 'rotate(90deg)' },
}));

/** What came of giving the course to a group or team. It takes no room until there is something. */
export const Outcome = styled('div')(({ theme }) => ({
  '& > :not(:empty)': { marginTop: theme.maker.space.md },
}));

/** A link that looks like the page's main button. */
export const WayLink = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.buttonLg,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 12,
  background: theme.maker.surface.action,
  color: theme.maker.text.onAction,
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  '&:hover': { background: theme.maker.surface.actionHover },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

/** The same size beside it, for a second thing to do. */
export const LookLink = styled(WayLink)(({ theme }) => ({
  background: theme.maker.surface.card,
  border: `1px solid ${theme.maker.border.default}`,
  color: theme.maker.text.primary,
  '&:hover': { background: theme.maker.surface.tertiaryHover },
}));
