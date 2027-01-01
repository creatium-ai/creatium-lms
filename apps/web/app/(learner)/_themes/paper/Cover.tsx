import type { JSX } from 'react';
import { defaultPictureOf, framed } from '../../../admin/(shell)/courses/_cover/picture';
import styles from './cover.module.css';

interface CoverProps {
  title: string;
  /** The address of the course's picture. Left out: the default one that goes with its name. */
  picture?: string;
  /** Asked for only once it is near the screen: for a list that can be long. */
  isLazy?: boolean;
}

/**
 * The photo of a course, the one the admin area shows. The name stands next to it, so it says
 * nothing itself. Whoever draws it gives the size.
 */
export function Cover({ title, picture, isLazy }: CoverProps): JSX.Element {
  return (
    <img
      className={styles.cover}
      data-cover
      loading={isLazy ? 'lazy' : undefined}
      {...framed(picture ?? defaultPictureOf(title))}
      alt=""
      decoding="async"
    />
  );
}
