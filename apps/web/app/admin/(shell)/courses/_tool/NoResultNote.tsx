'use client';

import { Notice } from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import type { JSX } from 'react';

/** Takes no room while there is nothing to say. */
const Told = styled('div')(({ theme }) => ({
  '&:not(:empty)': { marginTop: theme.maker.space.sm },
}));

/** Always in the page, so that a screen reader hears the text when it comes. */
export const NoResultNote = ({ text }: { text: string | null }): JSX.Element => (
  <Told role="status">{text === null ? null : <Notice tone="info">{text}</Notice>}</Told>
);
