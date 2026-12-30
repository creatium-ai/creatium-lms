'use client';

import { styled } from '@mui/material/styles';
import type { JSX } from 'react';
import { Round, Tile } from '../_library/add-styles';
import { KindIcon } from '../_outline/KindIcon';
import { WRITE_COPY as C } from './write-copy';

/** A tile on its side, before the ways to add what is somewhere already. */
export const WideTile = styled(Tile)({
  flexDirection: 'row',
  justifyContent: 'flex-start',
  gap: 14,
  height: 'auto',
  minHeight: 72,
  padding: '10px 14px',
  textAlign: 'start',
  '&:disabled': { opacity: 0.5, cursor: 'default' },
});

interface WriteTileProps {
  onClick: () => void;
  disabled?: boolean;
}

/** The way to the writing screen, wherever a lesson can be added. */
export const WriteTile = ({ onClick, disabled }: WriteTileProps): JSX.Element => (
  <WideTile type="button" disabled={disabled} onClick={onClick}>
    <Round>
      <KindIcon kind="page" />
    </Round>
    {C.write}
  </WideTile>
);
