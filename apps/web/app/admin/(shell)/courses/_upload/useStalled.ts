'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { useCallback, useSyncExternalStore } from 'react';

const DAY_MS = 86_400_000;
// The API gives up on whoever was checking a file after this long, and lets another one try.
const CHECKING_MS = 600_000;

// Checking starts the 24 hours again, so what is left of them says when that was.
const stalledFrom = ({ expiresAt }: VideoUpload): number =>
  Date.parse(expiresAt) - DAY_MS + CHECKING_MS;

/** Whether an upload has been "being checked" for so long that nobody can be at it any more. */
export function useStalled(upload: VideoUpload): boolean {
  const from = upload.state === 'completing' ? stalledFrom(upload) : null;
  const subscribe = useCallback(
    (tell: () => void) => {
      const timer =
        from === null ? undefined : setTimeout(tell, Math.max(0, from - Date.now()) + 1);
      return () => clearTimeout(timer);
    },
    [from],
  );
  return useSyncExternalStore(
    subscribe,
    () => from !== null && Date.now() > from,
    () => false,
  );
}
