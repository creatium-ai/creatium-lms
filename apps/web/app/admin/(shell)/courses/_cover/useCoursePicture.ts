'use client';

import { useEffect, useState } from 'react';
import { loadedPictureOf, pictureOf, type Pictured } from './picture';

/** The picture to draw for a course: its own, or the default one when it has none or it fails. */
export function useCoursePicture(course: Pictured): string {
  const address = loadedPictureOf(course);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (address === null) {
      return undefined;
    }
    // The picture in the server's HTML can fail before React listens to it, and that is never
    // told again. Asking for the same address here is what tells, early or late.
    const loader = new Image();
    loader.onerror = () => setFailed(address);
    loader.src = address;
    return () => {
      loader.onerror = null;
    };
  }, [address]);

  return pictureOf(
    address === failed ? { ...course, thumbnailUrl: null, coverVersion: null } : course,
  );
}
