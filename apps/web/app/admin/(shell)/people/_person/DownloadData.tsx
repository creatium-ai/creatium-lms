'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import { useDataDownload } from '../../../../_ui/useDownload';
import * as L from './layout';

/** Saves everything the LMS keeps about the person, as a file to give them. */
export function DownloadData({ personId }: { personId: string }): JSX.Element {
  const { busy, problem, run } = useDataDownload(`/admin-api/people/${personId}/data-export`);
  return (
    <L.SideButtons>
      <TouchButton variant="secondary" aria-disabled={busy || undefined} onClick={run}>
        {busy ? 'Preparing the file…' : 'Download their data'}
      </TouchButton>
      {problem === null ? null : (
        <Notice tone="warning" role="alert">
          {problem}
        </Notice>
      )}
    </L.SideButtons>
  );
}
