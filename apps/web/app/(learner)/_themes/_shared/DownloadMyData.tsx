'use client';

import type { JSX } from 'react';
import { useDataDownload } from '../../../_ui/useDownload';
import { useLook } from './look';

/** Saves everything the LMS keeps about the person, as a file. */
export function DownloadMyData(): JSX.Element {
  const { settings } = useLook();
  const { busy, problem, run } = useDataDownload('/learner-api/me/data-export');
  return (
    <div className={settings.data}>
      <button
        type="button"
        className={settings.download}
        aria-disabled={busy || undefined}
        onClick={run}
      >
        {busy ? 'Preparing your data…' : 'Download my data'}
      </button>
      <p role="alert" className={settings.note}>
        {problem}
      </p>
    </div>
  );
}
