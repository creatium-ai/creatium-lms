'use client';

import { styled } from '@mui/material/styles';
import { Row as CourseRow } from '../_deleted/styles';

export { About, Facts, Message, Name, Rows } from '../_deleted/styles';

export const Body = styled('div')({ display: 'grid', gap: 12, minWidth: 0 });

/** The dot goes with what follows it, so no line ends with one. */
export const Fact = styled('span')({
  display: 'inline-block',
  '&:not(:first-child)::before': { content: '"• "' },
});

/** The dialog has its own space at the sides. */
export const Row = styled(CourseRow)({ paddingInline: 0 });
