'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { keepOpenLmsAction } from './actions';

const COPY = {
  title: 'The LMS you had open is not available',
  why: 'You may have been removed from it, or it was closed.',
  another: 'another one of your LMSs',
  go: 'Continue',
} as const;

/** Said before the first page of another LMS, so nobody takes it for the one they had open. */
export function LmsGone({ name }: { name: string | null }): JSX.Element {
  const [open, setOpen] = useState(true);
  const close = (): void => {
    setOpen(false);
    // If it does not arrive, the next page says it again.
    keepOpenLmsAction().catch(() => undefined);
  };
  return (
    <Dialog
      open={open}
      size="sm"
      title={COPY.title}
      description={`${COPY.why} You are now in ${name ?? COPY.another}.`}
      onClose={close}
      actions={<Button onClick={close}>{COPY.go}</Button>}
    />
  );
}
