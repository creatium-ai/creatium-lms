export const COVER_COPY = {
  title: 'Cover picture',
  upload: 'Upload your own',
  change: 'Change',
  own: 'Your own picture',
  default: (shows: string): string => `${shows} (default)`,
  unreadable: 'This file could not be read as a picture. Choose a PNG, JPEG, WebP or SVG file.',
} as const;
