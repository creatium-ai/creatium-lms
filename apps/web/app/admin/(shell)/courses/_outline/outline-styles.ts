'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { SHORT_SCREEN } from '@open-lms/maker-ui';
import { Card } from '../../../_ui/parts';

export const SIDE = 22;
// Of the curriculum itself: beside the details it is narrower than a phone's on some tablets.
const WIDE = '@container curriculum (min-width: 520px)';

const beside = (columns: string): CSSObject => ({
  gridTemplateColumns: columns,
  gridTemplateRows: 'auto 1fr',
  gridTemplateAreas: '"title ." "modules details"',
});

/** Details then curriculum on a phone; from a tablet on its side, curriculum left, details right. */
export const Outline = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gridTemplateAreas: '"details" "title" "modules"',
  gap: '18px 24px',
  minWidth: 0,
  [theme.breakpoints.up('md')]: beside('minmax(0, 1fr) clamp(300px, 32%, 340px)'),
  [SHORT_SCREEN]: beside('minmax(0, 1fr) 300px'),
}));

export const Title = styled('h2')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  margin: 0,
  color: theme.maker.scale.teal['700'],
}));

export const Modules = styled('section')({
  containerType: 'inline-size',
  containerName: 'curriculum',
  gridArea: 'modules',
  display: 'grid',
  alignContent: 'start',
  gap: 14,
  minWidth: 0,
});

export const line = (theme: Theme): string => `1px solid ${theme.maker.border.default}`;

export const Module = styled(Card)(({ theme }) => ({
  minWidth: 0,
  padding: `16px ${SIDE}px 8px`,
  borderRadius: 20,
  [theme.breakpoints.down('sm')]: { padding: '14px 16px 6px' },
}));

export const Empty = styled(Card)({ padding: SIDE, borderRadius: 20 });

export const ModuleName = styled('h3')({ margin: 0 });

/** The whole line of a module opens and closes it. */
export const ModuleToggle = styled('button')(({ theme }) => ({
  ...theme.typography.h3,
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto auto',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  minHeight: 44,
  padding: '0 0 8px',
  border: 0,
  borderRadius: 12,
  background: 'none',
  color: theme.maker.scale.teal['700'],
  '&[data-quiet]': { color: theme.maker.text.secondary },
  fontSize: 18,
  lineHeight: 1.25,
  textAlign: 'left',
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  '& > svg': { width: 20, height: 20, transition: 'transform 160ms ease' },
  '&[aria-expanded="true"] > svg': { transform: 'rotate(180deg)' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '@media (prefers-reduced-motion: reduce)': { '& > svg': { transition: 'none' } },
}));

export const ModuleCount = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  whiteSpace: 'nowrap',
}));

/** Left out on a phone, where the name of the module needs the room. */
export const OptionalCount = styled('span')(({ theme }) => ({
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));

export const ModuleBody = styled('div')(({ theme }) => ({
  '&[hidden]': { display: 'none' },
  '&[data-named="true"]': { borderTop: line(theme) },
}));

/** "Module 1", in front of its name. */
export const ModulePlace = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: 'none',
  color: theme.maker.scale.gold['700'],
  fontWeight: 600,
  letterSpacing: 0,
}));

export const Items = styled('ul')(({ theme }) => ({
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li + li': { borderTop: line(theme) },
}));

export const Item = styled('li')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  alignItems: 'center',
  gap: 14,
  padding: '12px 0',
  color: theme.maker.text.secondary,
  [WIDE]: { gridTemplateColumns: 'auto minmax(0, 1fr) auto' },
}));

/** What the author wrote between two lessons. */
export const Between = styled('li')(({ theme }) => ({
  ...theme.typography.body2,
  padding: '12px 0',
  color: theme.maker.text.secondary,
  borderTop: line(theme),
  whiteSpace: 'pre-line',
  overflowWrap: 'anywhere',
  '&:first-of-type': { borderTop: 0 },
}));

/** The sign for what a lesson is. Only a course has a picture. */
export const KindTile = styled('span')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  width: 40,
  height: 40,
  borderRadius: 12,
  color: theme.maker.scale.gold['600'],
  background: `color-mix(in srgb, ${theme.maker.scale.gold['600']} 12%, transparent)`,
}));

export const ItemText = styled('div')({ display: 'grid', gap: 2, minWidth: 0 });

export const ItemName = styled('span')(({ theme }) => ({
  ...theme.typography.body1,
  color: theme.maker.text.primary,
  '&[data-quiet]': { color: theme.maker.text.secondary },
  fontSize: 16,
  fontWeight: theme.typography.fontWeightMedium,
  lineHeight: 1.3,
  overflowWrap: 'anywhere',
}));

export const ItemLink = styled(ItemName.withComponent('a'))(({ theme }) => ({
  // At least 24px to press, without moving the lines apart.
  justifySelf: 'start',
  padding: '4px 0',
  margin: '-4px 0',
  textDecoration: 'none',
  '&:hover': { color: theme.maker.text.link, textDecoration: 'underline' },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
}));

export const Soft = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
}));

export const Description = styled(Soft)(({ theme }) => ({
  [theme.breakpoints.down('sm')]: { display: 'none' },
}));

/** Show the lesson type inline or in its own column when there is room. */
export const TypeInLine = styled('span')({ [WIDE]: { display: 'none' } });
export const TypeColumn = styled(Soft)({ display: 'none', [WIDE]: { display: 'block' } });
