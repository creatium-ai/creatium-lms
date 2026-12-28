'use client';

import { styled } from '@mui/material/styles';
import { Checkbox } from '@open-lms/maker-ui';

export { Legend, Privacy as DaysField } from '../../outside-tools/_screen/styles';

export const Days = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.lg,
  '* + &': { marginTop: theme.maker.space.lg - theme.maker.space.xxs },
}));

export const DayRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.xs,
  [theme.breakpoints.down('sm')]: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  },
}));

export const Day = styled(Checkbox)(({ theme }) => {
  const { border, controlHeight, controlPaddingX, corner, scale, surface } = theme.maker;
  return {
    alignItems: 'center',
    minHeight: controlHeight.md,
    paddingInline: controlPaddingX.sm,
    border: '1px solid ' + border.input,
    background: surface.actionSecondary,
    borderRadius: corner.controlMd,
    '&:has(input:checked)': {
      background: scale.teal['50'],
      borderColor: surface.action,
      color: surface.action,
    },
    // A disabled, unselected day must not show the muted check of the last selected day.
    '& input:disabled:not(:checked) + [data-checkbox-box] svg': { visibility: 'hidden' },
    '&[data-disabled]:not(:has(input:checked))': { borderColor: border.default },
    [theme.breakpoints.down('sm')]: { minHeight: controlHeight.input },
  };
});

export const Footer = styled('div')(({ theme }) => ({
  marginTop: theme.maker.space.lg,
  borderTop: '1px solid ' + theme.maker.border.default,
  paddingTop: theme.maker.space.sm,
}));
