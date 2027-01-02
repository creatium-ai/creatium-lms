/** The browser would not copy the link, as on a site without https: the link is said instead. */
export const copyFailed = (link: string): string =>
  `This browser could not copy the link. Copy it from here: ${link}`;

export const VERSION_COPY = {
  history: 'Version history',
  back: 'Back to editing',
  restore: 'Restore this version',
  now: 'Now',
  saved: 'Last saved with the course',
  savedRestored: 'Last saved course version restored.',
  current: 'The page as it is',
  unknown: 'Unknown author',
  today: 'Today',
  yesterday: 'Yesterday',
  empty: 'No earlier versions yet. They appear here as you and your colleagues write.',
  loading: 'Loading versions',
  failed: 'The versions could not be loaded.',
  savedFailed: 'The saved page could not be loaded.',
  plain: 'This version has no chapters. A plain page cannot replace a book.',
  lost: 'This version could not be restored. Try again.',
  restored: (when: string) => `Version from ${when} restored.`,
  showing: (when: string) => `Showing ${when}.`,
  compare: 'Show changes',
  compared: 'Hide changes',
  same: 'The content is the same as the page now.',
  only: { version: 'Only in this version', now: 'Only in the page now' },
  differs: (then: number, now: number) =>
    `${then} ${then === 1 ? 'part' : 'parts'} only in this version, ${now} only in the page now.`,
} as const;
