import type { StaticImageData } from 'next/image';
import type { LearnerTheme } from '../../(learner)/_themes/types';
import sunset from '../(shell)/courses/_cover/photos/desk-sunset.webp';
import laptop from '../(shell)/courses/_cover/photos/laptop-window.webp';
import notebook from '../(shell)/courses/_cover/photos/notebook-window.webp';
import table from '../(shell)/courses/_cover/photos/team-table.webp';

/** A photo and the part of it that must stay in view. */
export interface Photo {
  src: string;
  at: string;
}

const photo = (image: unknown, at: string): Photo => ({ src: (image as StaticImageData).src, at });

export const PHOTOS = {
  sample: photo(notebook, '78% 50%'),
  create: photo(laptop, '30% 50%'),
  people: photo(table, '52% 50%'),
  /** Learner home, for a theme that has no picture of its own. */
  home: photo(sunset, '92% 50%'),
} as const;

/**
 * The theme's own photo, for the small picture of the LMS. On a light ground it is only paper, which
 * would look like a missing photo there, so Paper and Atlas have none.
 */
export const photoOfTheme = ({ ground, picture }: Pick<LearnerTheme, 'ground' | 'picture'>) =>
  ground === 'light' ? null : picture;
