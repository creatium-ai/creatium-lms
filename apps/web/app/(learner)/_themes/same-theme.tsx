'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, type ReactNode } from 'react';

/** The theme of the frame, which stays while the person moves from page to page. */
export const FrameTheme = createContext<LearnerThemeId | null>(null);
export const FrameCatalog = createContext<boolean | null>(null);

interface SameThemeProps {
  /** The theme the page is drawn in. */
  id: LearnerThemeId;
  hasCatalog?: boolean;
  children: ReactNode;
}

function Refresh(): null {
  const router = useRouter();
  useEffect(() => router.refresh(), [router]);
  return null;
}

/**
 * A page inside the frame. When an admin picked another theme since the frame was drawn, the page
 * waits for the new frame rather than show in the old one.
 */
export function SameTheme({ id, hasCatalog = false, children }: SameThemeProps): ReactNode {
  const frame = useContext(FrameTheme);
  const catalog = useContext(FrameCatalog);
  if (frame !== null && frame !== id) {
    return <Refresh />;
  }
  // A stale menu can refresh without hiding the page.
  return (
    <>
      {catalog !== null && catalog !== hasCatalog ? <Refresh /> : null}
      {children}
    </>
  );
}

/** Of one drawing for each theme, the one for the theme of the frame. */
export function InFrameTheme({
  drawings,
}: {
  drawings: Readonly<Record<LearnerThemeId, ReactNode>>;
}): ReactNode {
  const frame = useContext(FrameTheme);
  return frame === null ? null : drawings[frame];
}
