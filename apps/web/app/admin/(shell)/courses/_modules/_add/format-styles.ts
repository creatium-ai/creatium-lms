'use client';

import { alpha, styled } from '@mui/material/styles';
import { ToggleGroup } from '@open-lms/maker-ui';

/** Link, embed code or upload: the chosen one is a white key on a teal track. */
export const Formats = styled(ToggleGroup)(({ theme }) => {
  const { scale, surface } = theme.maker;
  const edge = `0 0 0 1px ${alpha(scale.teal['700'], 0.15)}`;
  return {
    justifySelf: 'start',
    flexWrap: 'nowrap',
    gap: 2,
    padding: 3,
    border: 0,
    borderRadius: 12,
    background: alpha(scale.teal['700'], 0.08),
    '& > button': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 36,
      padding: '0 18px',
      border: 0,
      borderRadius: 9,
      background: 'none',
      fontSize: theme.typography.fieldValue.fontSize,
    },
    '& > button[aria-pressed="true"], & > button[aria-pressed="true"]:hover': {
      background: surface.card,
      color: scale.teal['700'],
      fontWeight: 600,
      boxShadow: edge,
    },
    [theme.breakpoints.down('sm')]: {
      display: 'flex',
      justifySelf: 'stretch',
      '& > button': { flex: 1, minHeight: 44, padding: '0 6px' },
      // Three ways fit beside each other only without their pictures.
      '&:has(> button + button + button) > button': {
        flex: '1 1 auto',
        '& svg': { display: 'none' },
      },
    },
  };
});
