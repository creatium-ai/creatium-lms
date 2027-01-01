'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { reloadPage } from '../../../../_lms/leave';

export function Failed({ error }: { error: string | null }): JSX.Element | null {
  return error === null ? null : (
    <Notice
      tone="warning"
      action={
        <Button size="sm" variant="secondary" onClick={reloadPage}>
          Reload
        </Button>
      }
    >
      <span role="alert">{error}</span>
    </Notice>
  );
}
