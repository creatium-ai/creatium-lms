'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { useState, useSyncExternalStore } from 'react';
import { browserApi, cancelUpload } from './api';
import { aloneWith, waitOrWake } from './waiting';
import { UploadDesk, type DeskState, type DeskTools } from './desk';

/** This page's uploads, in this browser. What it is made with stays: a later render changes nothing. */
export function useDesk(
  own: Pick<DeskTools, 'start' | 'words' | 'looksItself'>,
  found: readonly VideoUpload[],
): { desk: UploadDesk; state: DeskState } {
  const [desk] = useState(
    () =>
      new UploadDesk(
        {
          ...browserApi,
          ...own,
          cancel: cancelUpload,
          alone: aloneWith,
          wait: waitOrWake,
          now: () => Date.now(),
        },
        found,
      ),
  );
  return { desk, state: useSyncExternalStore(desk.subscribe, desk.state, desk.state) };
}
