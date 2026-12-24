import type { JSX } from 'react';

const VIDEO =
  'M6.7 5.5h10.6a3.2 3.2 0 0 1 3.2 3.2v6.6a3.2 3.2 0 0 1-3.2 3.2H6.7a3.2 3.2 0 0 1-3.2-3.2V8.700a3.2 3.2 0 0 1 3.200-3.200zM10.500 9.500l4 2.500-4 2.500z';
const TALK =
  'M20 11.500c0 3.900-3.600 7-8 7-1 0-2-.2-2.900-.5L4.500 19.500l1.300-3.600A6.500 6.500 0 0 1 4 11.500c0-3.900 3.600-7 8-7s8 3.100 8 7z';
const PEOPLE =
  'M5.500 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0M13.500 10a2.500 2.500 0 1 0 5 0 2.500 2.500 0 1 0-5 0M3 18.500c.5-3 2.600-4.700 5.500-4.700s5 1.700 5.500 4.700M16.500 15c2.300 0 3.900 1.200 4.500 3.500';
const GLOBE =
  'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M4 12h16M12 4c2.500 2.300 3.500 5 3.500 8s-1 5.700-3.500 8c-2.500-2.300-3.500-5-3.500-8s1-5.700 3.500-8z';
const CHECKED =
  'M8 4h8a3 3 0 0 1 3 3v10.500a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.800 12.200l2.200 2.200 4.200-4.600';
const PAGE =
  'M8 4h8a3 3 0 0 1 3 3v10.500a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.800 9h6.400M8.800 12.500h6.400M8.800 16h3.500';

/** By what a lesson is, in the words the learner reads. Anything else is a page of its own. */
const ICONS: Readonly<Record<string, string>> = {
  Video: VIDEO,
  Coach: TALK,
  Roleplay: PEOPLE,
  'Web page': GLOBE,
  'Outside tool': GLOBE,
  Assessment: CHECKED,
};

/** `kind` can have a length behind it, as in "Video · 12 min". */
export function LessonIcon({ kind }: { kind: string }): JSX.Element {
  const [name = ''] = kind.split(' · ');
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name] ?? PAGE} />
    </svg>
  );
}
