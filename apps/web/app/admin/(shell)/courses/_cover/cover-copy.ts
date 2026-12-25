import { COPY as BRAND_COPY } from '../../brand/_screen/copy';

export const COVER_COPY = {
  title: 'Cover picture',
  now: (shows: string): string => `Cover picture: ${shows}`,
  change: 'Change',
  /** Read out for the button, which starts with the word that is seen on it. */
  changeLabel: 'Change cover picture',
  pictures: 'Pictures to choose from',
  upload: 'Upload',
  uploadLabel: 'Upload your own picture',
  own: 'Your own picture',
  chosen: 'Your own picture is chosen.',
  default: (shows: string): string => `${shows} (default)`,
  unreadable: 'This file could not be read as a picture. Choose a PNG, JPEG, WebP or SVG file.',
  tooLarge: BRAND_COPY.tooLarge,
} as const;
