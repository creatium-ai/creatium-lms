'use client';

import { Notice } from '@open-lms/maker-ui';
import { createContext, use, type JSX, type ReactNode } from 'react';
import { JOIN_COPY } from './copy';

const IsFull = createContext(false);

/** Says to what is inside whether all places of the course are taken. */
export function FullCourse({ full, children }: { full: boolean; children: ReactNode }) {
  return <IsFull value={full}>{children}</IsFull>;
}

/** Before an admin enrolls people in a course without a free place. They may. */
export function FullNotice(): JSX.Element | null {
  return use(IsFull) ? <Notice tone="warning">{JOIN_COPY.full}</Notice> : null;
}
