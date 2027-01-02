'use client';

import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { GIVE_COPY as C } from './copy';

export interface ProblemProps {
  title: string;
  text: string;
  onClose: () => void;
}

/** Why nothing could be chosen or given. */
export function Problem({ title, text, onClose }: ProblemProps): JSX.Element {
  return (
    <Dialog
      open
      phone="sheet"
      title={title}
      onClose={onClose}
      actions={
        <Button variant="secondary" onClick={onClose}>
          {C.close}
        </Button>
      }
    >
      <Notice tone="warning" role="alert">
        {text}
      </Notice>
    </Dialog>
  );
}
