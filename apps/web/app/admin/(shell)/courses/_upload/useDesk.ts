'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { browserApi, cancelUpload, startUpload } from './api';
import { aloneWith, waitOrWake } from './waiting';
import { UploadDesk, type DeskState } from './desk';

/** This page's uploads, in this browser. */
export function useDesk(
  course: { id: string; published: boolean },
  found: readonly VideoUpload[],
): { desk: UploadDesk; state: DeskState } {
  const shown = useRef(course.published);
  const [desk] = useState(
    () =>
      new UploadDesk(
        {
          ...browserApi,
          start: (body) => startUpload(course.id, body),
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
    shown.current = course.published;
    if (!course.published) {
      desk.draftShown();
    }
  }, [course, desk]);
  return { desk, state: useSyncExternalStore(desk.subscribe, desk.state, desk.state) };
}
