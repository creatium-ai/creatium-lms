'use client';

import { styled } from '@mui/material/styles';

/** It takes focus once something is said, so it has no outline of its own. */
export const Said = styled('div')({ minWidth: 0, '&:focus': { outline: 'none' } });
