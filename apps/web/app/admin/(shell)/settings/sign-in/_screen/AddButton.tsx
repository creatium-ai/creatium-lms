'use client';

import { Button, PlusIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';

interface AddButtonProps {
  label: string;
  onClick: () => void;
}

/** The way to add to a card's list: in the card's heading, or under the list. */
export function AddButton({ label, onClick }: AddButtonProps): JSX.Element {
  return (
    <Button variant="secondary" startIcon={<PlusIcon />} onClick={onClick}>
      {label}
    </Button>
  );
}
