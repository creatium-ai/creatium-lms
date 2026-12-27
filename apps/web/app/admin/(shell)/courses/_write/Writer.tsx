'use client';

import dynamic from 'next/dynamic';

/** The writing screen and its editor, which nobody downloads before they write. */
export const Writer = dynamic(() => import('./PageWriter'), { ssr: false });
