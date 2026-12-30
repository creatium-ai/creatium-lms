'use client';

import { createContext, useContext, useState, type JSX, type ReactNode } from 'react';
import { PreviewProgress } from './progress';

const ProgressContext = createContext<PreviewProgress | null>(null);

/** Around all pages of one preview: what is done on one of them is still done on the next. */
export function PreviewRoom({ children }: { children: ReactNode }): JSX.Element {
  const [progress] = useState(() => new PreviewProgress());
  return <ProgressContext value={progress}>{children}</ProgressContext>;
}

export function usePreviewProgress(): PreviewProgress {
  const progress = useContext(ProgressContext);
  if (progress === null) {
    throw new Error('A preview is drawn inside PreviewRoom');
  }
  return progress;
}
