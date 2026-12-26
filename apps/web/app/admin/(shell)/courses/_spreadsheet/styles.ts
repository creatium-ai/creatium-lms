'use client';

import { styled } from '@mui/material/styles';
import { Counts, Who } from '../../people/_import/styles';

/** How many there are of what. Two share the whole width too. */
export const Tiles = styled(Counts)({
  '&:not(:has(> :nth-of-type(3)))': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
});

/** What a line says, one thing under the other. */
export const Whole = styled(Who)({ gridColumn: '1 / -1' });
