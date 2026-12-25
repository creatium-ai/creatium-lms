import type { JSX } from 'react';
import { defaultPictureOf, framed } from '../../../admin/(shell)/courses/_cover/picture';
import styles from './cover.module.css';

interface CoverProps {
  title: string;
  /** The address of the course's picture. Left out: the default one that goes with its name. */
  picture?: string;
}

/**
 * The photo of a course, the one the admin area shows. The name stands next to it, so it says
 * nothing itself. Whoever draws it gives the size.
 */
export function Cover({ title, picture }: CoverProps): JSX.Element {
  return (
    <img
      className={styles.cover}
      data-cover
      {...framed(picture ?? defaultPictureOf(title))}
      alt=""
      decoding="async"
    />
  );
}
