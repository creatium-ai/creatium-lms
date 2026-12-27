'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { browserApi, cancelUpload, startUpload } from './api';
import { aloneWith, waitOrWake } from './waiting';
import { UploadDesk, type DeskState } from './desk';

/** This page's uploads, in this browser. */
export function useDesk(
  { id, published }: { id: string; published: boolean },
  found: readonly VideoUpload[],
): { desk: UploadDesk; state: DeskState } {
  const shown = useRef(published);
  useEffect(() => {
    shown.current = published;
  }, [published]);
  const [desk] = useState(
    () =>
      new UploadDesk(
        {
          ...browserApi,
          start: (body) => startUpload(id, body),
          cancel: cancelUpload,
          alone: aloneWith,
          wait: waitOrWake,
          isPublished: () => shown.current,
          now: () => Date.now(),
        },
        found,
      ),
  );
  return { desk, state: useSyncExternalStore(desk.subscribe, desk.state, desk.state) };
}
