'use client';

import { styled } from '@mui/material/styles';
import { Row as CourseRow } from '../_deleted/styles';

export { About, Fact, Facts, Message, Name, Rows } from '../_deleted/styles';

export const Body = styled('div')({ display: 'grid', gap: 12, minWidth: 0 });

/** The dialog has its own space at the sides. */
export const Row = styled(CourseRow)({ paddingInline: 0 });
