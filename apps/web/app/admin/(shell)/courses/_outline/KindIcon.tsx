import type { LinkActivity } from '@open-lms/contracts';
import type { JSX } from 'react';
import type { CurriculumItem } from './course-modules';

const PACKAGE = 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z';

type IconKind = CurriculumItem['kind'] | LinkActivity;

/** The plain line glyphs of the design's preview, on its 24px grid. */
const PATH: Readonly<Record<IconKind, string>> = {
  link: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM3.5 12h17M12 3.5c2.6 2.6 2.6 14.4 0 17M12 3.5c-2.6 2.6-2.6 14.4 0 17',
  page: 'M6 3.5h8l4.5 4.500V20.500H6zM14 3.500V8h4.500M9 12h6M9 15.500h6',
  // The sheet of a page, with an arrow up into it in place of lines.
  file: 'M6 3.5h8l4.5 4.500V20.500H6zM14 3.500V8h4.500M12 17.500v-5.500M9.500 14.300L12 11.800l2.500 2.500',
  questions:
    'M4 4.5h16v12h-9l-4 3.5v-3.5H4zM9.800 8.700a2.200 2.200 0 1 1 3.200 2c-.7.3-1 .7-1 1.300M12 14v.1',
  poll: 'M5 20.5V12M12 20.5V4M19 20.5V8.500',
  video:
    'M4 6.5h11a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V8A1.5 1.5 0 0 1 4 6.5zM16.5 10.5l5-2.5v8l-5-2.5',
  coach: 'M12 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM5 20c1-3.5 3.6-5.5 7-5.5s6 2 7 5.5',
  roleplay: 'M4 5.5h10v7H8l-4 3zM14 9h6v8l-3-2h-5',
  lti: 'M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9',
  scorm: PACKAGE,
  cmi5: PACKAGE,
  // A page of a calendar.
  session: 'M4 6h16v14.500H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4',
  // Lines of a list, each with its mark.
  collection: 'M9 6h11M9 12h11M9 18h11M4.500 6h.010M4.500 12h.010M4.500 18h.010',
  // A sheet with a pencil on it.
  assignment:
    'M12 20.5H6v-17h8l4.5 4.500V11M14 3.500V8h4.500M12.500 20.500l.500-2.500 6-6 2 2-6 6z',
  assessment: 'M6 4.5h12v16H6zM9 3.5h6v2.5H9zM9 13l2 2 4-4',
  simulation: 'M3.5 5h17v11h-17zM9 20h6M12 16v4M10 8l5 2.5-5 2.5z',
  other: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z',
};

export function KindIcon({ kind }: { kind: IconKind }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATH[kind]} />
    </svg>
  );
}
