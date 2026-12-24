'use client';

import { Button, PlusIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';

interface AddButtonProps {
  label: string;
  onClick: () => void;
  /** As wide as the card, for the end of it. */
  wide?: boolean;
}

/** The way to add to a card's list: in the card's heading, or under the list. */
export function AddButton({ label, onClick, wide }: AddButtonProps): JSX.Element {
  return (
    <Button variant="secondary" fullWidth={wide} startIcon={<PlusIcon />} onClick={onClick}>
      {label}
    </Button>
  );
}
