'use client';

import { useSyncExternalStore } from 'react';
import { pageLms } from './page-lms';

const never = () => () => undefined;

/** The LMS this tab is of, for an address on the page. Null until the page has begun. */
export const usePageLms = (): string | null => useSyncExternalStore(never, pageLms, () => null);
