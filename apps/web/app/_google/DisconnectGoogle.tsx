'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { GOOGLE_COPY as C, type GoogleLinkState } from './use-google-link';

export function DisconnectGoogle({ link }: { link: GoogleLinkState }): JSX.Element {
  return (
    <ConfirmDialog
      open={link.asked}
      title={C.title}
      message={C.message}
      confirmLabel={C.disconnect}
      loading={link.busy}
      onConfirm={() => void link.leave()}
      onClose={link.close}
    />
  );
}
