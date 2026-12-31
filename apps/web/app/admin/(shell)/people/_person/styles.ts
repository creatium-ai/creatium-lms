'use client';

import { styled } from '@mui/material/styles';
import { WARNING } from '../../../../_brand/warning';
import { ShellLink } from '../../../_ui/parts';
import { TouchButton } from '../../../_ui/TouchButton';

const WRAP = 'anywhere';

export const Stack = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
}));

/** Label and value pairs; side by side on a wide screen, stacked on a phone. */
export const Facts = styled('dl')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '160px minmax(0, 1fr)',
  gap: `${theme.maker.space.sm}px ${theme.maker.space.md}px`,
  margin: 0,
  minWidth: 0,
  [theme.breakpoints.down('sm')]: {
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: theme.maker.space.xxs,
    '& dd': { marginBottom: theme.maker.space.sm },
  },
}));

export const FactLabel = styled('dt')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
}));

export const FactValue = styled('dd')(({ theme }) => ({
  ...theme.typography.body,
  margin: 0,
  minWidth: 0,
  color: theme.maker.text.primary,
  overflowWrap: WRAP,
}));

export const Inline = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.xs,
}));

export const Buttons = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
}));

export const Form = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  maxWidth: 520,
  minWidth: 0,
  '&[data-wide]': { maxWidth: 'none' },
}));

/** Inputs beside each other, two at most, while there is room for both. */
export const Pairs = styled('div')(({ theme }) => ({
  display: 'grid',
  alignItems: 'start',
  gap: theme.maker.space.md,
  minWidth: 0,
  '[data-wide] &': {
    gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, max(250px, 50% - ${theme.maker.space.md}px)), 1fr))`,
  },
}));

export const RoleList = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  minWidth: 0,
}));

export const RoleItem = styled('li')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
  paddingBottom: theme.maker.space.md,
  borderBottom: `1px solid ${theme.maker.border.default}`,
  '&:last-of-type': { paddingBottom: 0, borderBottom: 0 },
}));

/** Short facts one under the other, with no line between them. */
export const PlainList = styled(RoleList)(({ theme }) => ({ gap: theme.maker.space.xs }));

export const GroupItem = styled('li')({ display: 'grid', justifyItems: 'start', minWidth: 0 });

export const GroupLink = styled(ShellLink)(({ theme }) => ({
  ...theme.typography.label,
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 24,
  color: theme.maker.text.primary,
  textDecoration: 'none',
  overflowWrap: WRAP,
  borderRadius: theme.maker.corner.controlSm,
  '&:hover': { textDecoration: 'underline', textUnderlineOffset: 3 },
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '@media (pointer: coarse)': { minHeight: 44 },
}));

export const RoleName = styled('p')(({ theme }) => ({
  ...theme.typography.label,
  margin: 0,
  color: theme.maker.text.primary,
  overflowWrap: WRAP,
}));

export const Small = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
  overflowWrap: WRAP,
}));

export const TeamRoles = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
  marginTop: theme.maker.space.sm,
}));

export const TeamRole = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xxs,
  minWidth: 0,
}));

export const TeamNames = styled('ul')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'grid',
  gap: theme.maker.space.xxs,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  minWidth: 0,
  color: theme.maker.text.primary,
  overflowWrap: WRAP,
}));

/** A reason or a source under a switch's description, and read out as part of it. */
export const SwitchNote = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'block',
  marginTop: theme.maker.space.xs,
  color: theme.maker.text.secondary,
  overflowWrap: WRAP,
}));

/** Short facts under their names, for the narrow card. */
export const OwnFacts = styled('dl')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.sm,
  margin: `0 0 ${theme.maker.space.xxs}px`,
  minWidth: 0,
  '& > div': { minWidth: 0 },
  '& dt': {
    ...theme.typography.caption,
    color: theme.maker.text.secondary,
    overflowWrap: WRAP,
  },
  '& dd': {
    ...theme.typography.label,
    margin: 0,
    color: theme.maker.text.primary,
    overflowWrap: WRAP,
  },
}));

export const Title = styled('span')({ overflowWrap: WRAP });

/** A change that is seldom made: its words alone, in the brown of what cannot be taken lightly. */
export const QuietButton = styled(TouchButton)({
  justifySelf: 'start',
  '&&:not(:disabled)': { color: WARNING.strong },
});

/** Turns an account off, in the red of what takes something away, or on again. */
export const AccountButton = styled(TouchButton)(({ theme }) => ({
  '&&[data-danger]:not(:disabled)': { color: theme.maker.status.error.fg },
}));
