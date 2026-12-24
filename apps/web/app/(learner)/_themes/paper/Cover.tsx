import type { JSX } from 'react';
import { defaultPictureOf } from '../../../admin/(shell)/courses/_cover/picture';
import styles from './cover.module.css';

/**
 * The photo of a course, picked from its name as in the admin area, so both show the same one.
 * The name stands next to it, so it says nothing itself. Whoever draws it gives the size.
 */
export function Cover({ title }: { title: string }): JSX.Element {
  return (
    <img
      className={styles.cover}
      data-cover
      src={defaultPictureOf(title)}
      alt=""
      decoding="async"
    />
  );
}
