'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import type { JSX } from 'react';
import styles from './admin-motion.module.css';

/** The server and reduced-motion clients only need the first still. */
export function AdminBackdrop(): JSX.Element {
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)');
  return (
    <div className={styles.adminReel} aria-hidden="true" data-motion={motion || undefined}>
      {(motion ? [1, 2, 3, 4, 5] : [1]).map((n) => (
        <figure key={n} className={styles.adminShot}>
          <img
            alt=""
            src={`/entry/admin/scene-${n}.webp`}
            fetchPriority={n === 1 ? 'high' : 'low'}
          />
        </figure>
      ))}
    </div>
  );
}
