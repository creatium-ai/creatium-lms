import type { JSX } from 'react';

const PATH = {
  link: 'M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1',
  embed: 'M8.500 7.500L4 12l4.500 4.500M15.500 7.500L20 12l-4.500 4.500',
  upload: 'M12 15.500V4.500M7.500 9L12 4.500 16.500 9M4.500 15v4.500h15V15',
  library: 'M4.500 5h4v14.500h-4zM8.500 5h4v14.500h-4zM13.500 6.200l3.600-1 3.400 13.200-3.600 1z',
} as const;

/** The line glyphs of this dialog that no lesson has. */
export function AddIcon({ name }: { name: keyof typeof PATH }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATH[name]} />
    </svg>
  );
}
