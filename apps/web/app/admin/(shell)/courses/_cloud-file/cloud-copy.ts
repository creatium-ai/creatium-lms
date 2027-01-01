export const CLOUD_COPY = {
  lead: 'Or copy one from',
  waiting: (from: string): string => `Waiting for ${from}`,
  /** The new window may be behind this one. */
  listed: 'Sign in and allow it in the new window. Then pick the file here.',
  picked: 'Sign in and pick the file in the new window.',
  cancel: 'Cancel',
  blocked: 'Your browser blocked the new window. Allow it for this site, then try again.',
  refused: (from: string): string => `${from} did not allow it, so nothing was copied.`,
  nothing: 'No file was picked. Try again.',
  list: {
    loading: 'Loading the files',
    back: 'Back',
    more: 'Show more',
    retry: 'Try again',
    folder: 'Folder',
    tooLarge: 'Too large for this LMS',
    empty: 'No PDF, Word or PowerPoint file here.',
  },
} as const;
