'use client';

import { styled } from '@mui/material/styles';
import { TEAL } from '../_course/tones';

const FROM_TABLET = '@media (width >= 700px)';

/** Glass of the theme, as its other cards, and as wide as the course it stands under. */
export const Root = styled('section')({
  boxSizing: 'border-box',
  width: 'min(100%, var(--course-width, 1200px))',
  minWidth: 0,
  marginTop: 28,
  padding: 18,
  color: 'var(--ink)',
  background: 'var(--under-course, var(--glass))',
  backdropFilter: 'var(--under-course-blur, none)',
  border: '1px solid var(--glass-edge)',
  borderRadius: 'var(--corner)',
  fontVariantNumeric: 'tabular-nums',
  [FROM_TABLET]: { padding: '26px 28px' },
});

export const Head = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: '4px 20px',
  '& h2': {
    margin: 0,
    color: TEAL,
    fontSize: 20,
    fontWeight: 500,
    lineHeight: '26px',
    letterSpacing: '-0.025em',
  },
  '& p': { margin: 0, fontSize: 16, lineHeight: '24px' },
  '& b': { fontWeight: 600 },
});
