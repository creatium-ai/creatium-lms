'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, type ReactNode } from 'react';

/** The theme of the frame, which stays while the person moves from page to page. */
export const FrameTheme = createContext<LearnerThemeId | null>(null);

interface SameThemeProps {
  /** The theme the page is drawn in. */
  id: LearnerThemeId;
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
export function SameTheme({ id, children }: SameThemeProps): ReactNode {
  const frame = useContext(FrameTheme);
  return frame === null || frame === id ? children : <Refresh />;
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
