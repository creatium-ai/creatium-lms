'use client';

import { styled, type CSSObject, type Theme } from '@mui/material/styles';
import { Empty } from '../../_outline/outline-styles';

// Steps of the list's own width, as in the modules editor.
const M = '@container path (min-width: 480px)';
const BEFORE_M = '@container path (max-width: 479.95px)';
const L = '@container path (min-width: 560px)';
const TARGET = 44;

const line = (theme: Theme): string => `1px solid ${theme.maker.border.default}`;

export const TitleRow = styled('div')({
  gridArea: 'title',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  minWidth: 0,
});

export const CourseList = styled('section')({
  gridArea: 'modules',
  containerType: 'inline-size',
  containerName: 'path',
  display: 'grid',
  alignContent: 'start',
  minWidth: 0,
});

/** What came of a change. An empty message takes no room. */
export const Messages = styled('div')({ '& > :not(:empty)': { marginBottom: 14 } });

/** What came of what was done with the path. Empty, it takes no room, nor the gap before it. */
export const Came = styled('div')({
  display: 'contents',
  '& > :empty': { position: 'absolute' },
});

/** The three steps of a path that has no courses yet. */
export const Steps = styled('ol')(({ theme }) => ({
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    alignItems: 'start',
    gap: 12,
    padding: '12px 0',
  },
  '& > li + li': { borderTop: line(theme) },
}));

export const StepNumber = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  display: 'grid',
  placeItems: 'center',
  width: 26,
  height: 26,
  borderRadius: '50%',
  border: `1px solid ${theme.maker.border.bold}`,
  color: theme.maker.text.secondary,
  fontWeight: 600,
  '[data-now] > &': {
    color: theme.maker.text.onAction,
    background: theme.maker.surface.action,
    borderColor: 'transparent',
  },
}));

export const StepText = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  justifyItems: 'start',
  gap: 4,
  minWidth: 0,
  paddingTop: 3,
  fontSize: 14.5,
  '[data-now] > & > :first-of-type': { fontWeight: theme.typography.fontWeightMedium },
  '& > button': { marginTop: 6 },
  [theme.breakpoints.down('sm')]: { justifyItems: 'stretch' },
}));

export const EmptyCard = styled(Empty)({ paddingBlock: 6 });

/** It takes focus when the row that had it goes, so it has no outline. */
export const Rows = styled('ol')({
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '&:focus': { outline: 'none' },
});

/** Where a dragged row lands: a line over the row it comes before, or under the last. */
const dropLine = (theme: Theme): CSSObject => {
  const mark = (side: 'top' | 'bottom'): CSSObject => ({
    content: '""',
    position: 'absolute',
    insetInline: 0,
    [side]: -1,
    height: 2,
    borderRadius: 1,
    background: theme.maker.border.focused,
  });
  return {
    position: 'relative',
    '&[data-drop="before"]::before': mark('top'),
    '&[data-drop="after"]::after': mark('bottom'),
  };
};

export const Row = styled('li')(({ theme }) => ({
  ...dropLine(theme),
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: 12,
  minHeight: 68,
  padding: '11px 0',
  [BEFORE_M]: { '& + &': { borderTop: line(theme) } },
  '& > :last-child': { marginRight: -8 },
  '&[data-lifted]': {
    zIndex: 2,
    pointerEvents: 'none',
    background: theme.maker.input.color.dragoverFill,
  },
  [M]: { gridTemplateColumns: 'auto auto minmax(0, 1fr) auto' },
  [L]: { gridTemplateColumns: 'auto auto auto minmax(0, 1fr) auto' },
}));

/** Dragging is for a wide page. The menus do the same at every width, and by keyboard. */
export const Grip = styled('span')(({ theme }) => ({
  display: 'none',
  width: 28,
  height: TARGET,
  marginLeft: -10,
  marginRight: -8,
  color: theme.maker.border.bold,
  cursor: 'grab',
  touchAction: 'none',
  userSelect: 'none',
  '&:hover': { color: theme.maker.text.secondary },
  '&:active': { cursor: 'grabbing' },
  [L]: { display: 'grid', placeItems: 'center' },
}));

export const Place = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  minWidth: 18,
  color: theme.maker.scale.gold['700'],
  fontSize: 13,
  fontWeight: 600,
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
}));

/** The pictures hang on one gold line, which says the courses follow each other. */
export const Picture = styled('span')(({ theme }) => ({
  position: 'relative',
  display: 'none',
  '[data-row] + [data-row] > &::before': {
    content: '""',
    position: 'absolute',
    bottom: '100%',
    left: '50%',
    width: 1,
    height: 22,
    background: theme.maker.scale.gold['300'],
  },
  '[data-lifted] > &::before, [data-lifted] + [data-row] > &::before': { display: 'none' },
  '& > img': {
    display: 'block',
    width: 112,
    height: 70,
    objectFit: 'cover',
    borderRadius: 14,
  },
  [M]: { display: 'block' },
}));
