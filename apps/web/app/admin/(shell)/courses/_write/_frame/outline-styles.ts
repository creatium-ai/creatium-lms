'use client';

import { makerTokens } from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { belowBarTop } from '../below-bar';
import { WIDE } from './styles';

const outlineTitle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

export const Outline = styled('nav')(({ theme }) => ({
  ...theme.typography.bodySm,
  minWidth: 0,
  maxHeight: '25dvh',
  overflow: 'auto',
  padding: 8,
  marginBottom: 8,
  '& > div': { ...outlineTitle, fontWeight: makerTokens.fontWeight.medium },
  '& > p': { color: theme.maker.text.secondary },
  '& > button': {
    font: 'inherit',
    textAlign: 'start',
    overflowWrap: 'anywhere',
    background: 'none',
    color: 'inherit',
    display: 'block',
    width: '100%',
    cursor: 'pointer',
    padding: '8px 10px',
    border: 0,
    borderLeft: `2px solid ${theme.maker.border.default}`,
    '&[data-small="true"]': { paddingLeft: 24 },
    '&:hover,&:focus-visible': {
      background: theme.maker.surface.inset,
      borderColor: theme.maker.border.focused,
    },
  },
  [WIDE]: {
    gridColumn: 3,
    gridRow: 1,
    alignSelf: 'start',
    position: 'sticky',
    top: belowBarTop,
    maxWidth: 260,
    marginLeft: 14,
    maxHeight: `calc(100dvh - ${belowBarTop} - 28px)`,
  },
}));
