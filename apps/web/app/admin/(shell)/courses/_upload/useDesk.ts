'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { browserApi, cancelUpload } from './api';
import { aloneWith, waitOrWake } from './waiting';
import { UploadDesk, type DeskState, type DeskTools } from './desk';

/** This page's uploads, in this browser. What it is made with stays: a later render changes nothing. */
export function useDesk(
  own: Pick<DeskTools, 'start' | 'words' | 'looksItself'>,
  found: readonly VideoUpload[],
  /** The course as the page shows it. Left out: a completion does not ask whether it was a draft. */
  course?: { published: boolean },
): { desk: UploadDesk; state: DeskState } {
  const shown = useRef(course?.published);
  const [desk] = useState(
    () =>
      new UploadDesk(
        {
          ...browserApi,
          ...own,
          cancel: cancelUpload,
          alone: aloneWith,
          wait: waitOrWake,
          isPublished: () => shown.current,
          now: () => Date.now(),
        },
        found,
      ),
  );
  // A fresh draft can replace a draft even when only the upload learned of publication.
  useEffect(() => {
    shown.current = course?.published;
    if (course?.published === false) {
      desk.draftShown();
    }
  }, [course, desk]);
  return { desk, state: useSyncExternalStore(desk.subscribe, desk.state, desk.state) };
}
