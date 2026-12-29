import type { JSX } from 'react';

/** The plain line glyphs of the toolbar, on a 24px grid. */
const PATH = {
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 5h8M6 19h8M14 5l-4 14',
  underline: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14',
  strike:
    'M4 12h16M16.500 8c-.4-2-2-3-4.500-3-2.700 0-4.500 1.300-4.500 3.400M7.500 16c.4 2 2 3 4.500 3 2.800 0 4.600-1.300 4.600-3.500',
  superscript:
    'M4 8l8 10M12 8L4 18M16 5.500c.2-1.200 3.600-1.300 3.600.6 0 1.300-3.600 2-3.600 3.900h3.800',
  subscript:
    'M4 5l8 10M12 5L4 15M16 15.500c.2-1.200 3.600-1.300 3.600.6 0 1.300-3.600 2-3.600 3.900h3.800',
  code: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  color: 'M7 15l5-11 5 11M9 11.500h6M5 20h14',
  highlight: 'M14.500 4.500l5 5-8 8h-5v-5zM11 8l5 5M4 20.500h16',
  plain: 'M6 5h12M12 5l-1.500 9M5 19h8M16 15l4 4M20 15l-4 4',
  bullets: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  numbers:
    'M10 6h10M10 12h10M10 18h10M4 4.500l1.500-.5v4M4 15.500c.4-1 2.500-.9 2.500.4 0 1-2.500 1.600-2.500 3.100h2.700',
  checks:
    'M10.500 7H20M10.500 17H20M3.500 7l1.700 1.700L8.500 5.300M3.500 17l1.700 1.700 3.300-3.400',
  alignStart: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  alignEnd: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  alignJustify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  indent: 'M4 5h16M11 10h9M11 14h9M4 19h16M4 9.500l3 2.500-3 2.500',
  outdent: 'M4 5h16M11 10h9M11 14h9M4 19h16M7 9.500L4 12l3 2.500',
  quote: 'M10 7H5v6h5zM10 13c0 2.500-1.500 4-4 4.500M20 7h-5v6h5zM20 13c0 2.500-1.500 4-4 4.500',
  link: 'M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1',
  picture:
    'M4 5h16v14H4zM8.500 11a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM4 17l5-4 3.500 2.500L16 12l4 3.500',
  video: 'M3.500 5.500h17v13h-17zM10 9l5 3-5 3z',
  embed: 'M3.5 5.5h17v13h-17zM3.5 9h17M10.5 11.5L8 13.8l2.5 2.2M13.5 11.5l2.5 2.3-2.5 2.2',
  package: 'M12 3.500l8 4.200v8.600l-8 4.200-8-4.200V7.700zM4 7.700l8 4.300 8-4.300M12 12v8.500',
  line: 'M4 12h16',
  note: 'M9 18h6M10 21h4M8.500 15c-1.700-1.200-2.500-2.900-2.500-5a6 6 0 0 1 12 0c0 2.100-.8 3.800-2.500 5z',
  button: 'M3.500 8h17v8h-17zM8 12h7M13 10l2 2-2 2',
  table: 'M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14',
  fold: 'M4 5h16v5H4zM4 14h16M4 18.500h10M14 7l1.500 1.300L17 7',
  addRow: 'M4 5h16v7H4zM12 15v6M9 18h6',
  addColumn: 'M5 4h7v16H5zM15 12h6M18 9v6',
  removeRow: 'M4 5h16v7H4zM9 18h6',
  removeColumn: 'M5 4h7v16H5zM15 12h6',
  removeTable: 'M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 11v5M13.500 11v5',
  merge:
    'M4 5h16v14H4zM12 5v3M12 16v3M7 12h3.500M17 12h-3.500M9 10.500l1.500 1.500L9 13.500M15 10.500L13.500 12l1.500 1.500',
  wider: 'M8 5v14M16 5v14M5 9.500L2.500 12 5 14.500M19 9.500l2.500 2.500-2.500 2.500',
  narrower: 'M9 5v14M15 5v14M3.500 9.500L6 12l-2.500 2.500M20.500 9.500L18 12l2.500 2.500',
  sortUp: 'M4 7h6M4 12h9M4 17h12M18.500 14V5M16 7.500L18.500 5 21 7.500',
  sortDown: 'M4 7h12M4 12h9M4 17h6M18.500 10v9M16 16.500l2.500 2.500 2.500-2.500',
  cellColor: 'M4 5h16v14H4zM4 13L12 5M4 19L18 5M12 19l8-8',
  find: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L20 20',
  symbol: 'M5 19h4.500v-2.500a6 6 0 1 1 5 0V19H19',
  previous: 'M6 15l6-6 6 6',
  next: 'M6 9l6 6 6-6',
  exact: 'M3 18L7.500 6 12 18M4.500 14h6M20.500 11v7M20.500 14.500a2.800 3.500 0 1 0 0 .1',
  math: 'M3.500 13l2-1 3 7L12.500 5H20M14 11.500l5.500 6.500M19.500 11.500L14 18',
  contents:
    'M4 6h11M7 10.500h8M7 15h8M4 19.500h11M19.500 6h.01M19.500 10.500h.01M19.500 15h.01M19.500 19.500h.01',
  footnote: 'M4 7h9M4 11h6M17 5l2-1v6M4 16h16M4 20h10',
  plus: 'M12 5v14M5 12h14',
  undo: 'M9 7L4.500 11.500 9 16M5 11.500h9a5 5 0 0 1 0 8h-2',
  redo: 'M15 7l4.500 4.500L15 16M19 11.500h-9a5 5 0 0 0 0 8h2',
  paint: 'M4 4h13v6H4zM17 7h3v6h-9v3M9.5 16h3v5h-3z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
} as const;

export type ToolName = keyof typeof PATH;

const WIDTH: Partial<Record<ToolName, number>> = { bold: 2.4, color: 2, more: 3 };

export const ToolIcon = ({ name }: { name: ToolName }): JSX.Element => (
  <svg
    viewBox="0 0 24 24"
    width={20}
    height={20}
    fill="none"
    stroke="currentColor"
    strokeWidth={WIDTH[name] ?? 1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d={PATH[name]} />
  </svg>
);
