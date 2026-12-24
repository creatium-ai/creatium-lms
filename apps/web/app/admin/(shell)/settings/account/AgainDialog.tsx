'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { COPY as C } from './copy';

/** The way they sign in changes only right after a sign-in. Nothing typed is kept across it. */
export function AgainDialog(props: { href: string; onClose: () => void }): JSX.Element {
  const { href, onClose } = props;
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      phone="sheet"
      title={C.againTitle}
      description={C.againBody}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {C.cancel}
          </Button>
          <Button onClick={() => window.location.assign(href)}>{C.again}</Button>
        </>
      }
    />
  );
}
