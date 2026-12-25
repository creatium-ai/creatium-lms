'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';

/** What came of giving a course. The region stays in the page, so the text is read out. */
export function Said({ text }: { text: string | null }): JSX.Element {
  return <div role="status">{text === null ? null : <Notice tone="info">{text}</Notice>}</div>;
}
