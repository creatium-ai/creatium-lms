'use client';

import type { JSX } from 'react';
import { useDataDownload } from '../../../_ui/useDownload';
import { useLook } from './look';

interface Props {
  children?: (control: JSX.Element, hasMessage: boolean) => JSX.Element;
}

/** Saves everything the LMS keeps about the person, as a file. */
export function DownloadMyData({ children }: Props): JSX.Element {
  const { settings } = useLook();
  const { busy, message, run } = useDataDownload('/learner-api/me/data-export');
  const control = (
    <div className={settings.data}>
      <button
        type="button"
        className={settings.download}
        aria-disabled={busy || undefined}
        onClick={run}
      >
        Download my data
      </button>
      <p role="status" aria-label="Download" className={settings.note}>
        {message}
      </p>
    </div>
  );
  return children ? children(control, !!message) : control;
}
