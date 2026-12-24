import type { LinkActivity } from '@open-lms/contracts';
import type { ShownKind } from '../../../../_api/course-shape';
import type { CurriculumModule } from './course-modules';

const PACKAGE = ['a package', 'packages'] as const;
/** One of a kind, and several. A type this page does not know has no word here. */
const WORDS: Readonly<Partial<Record<ShownKind | LinkActivity, readonly [string, string]>>> = {
  link: ['a web page', 'web pages'],
  page: ['a page', 'pages'],
  video: ['a video', 'videos'],
  coach: ['a coach', 'coaches'],
  roleplay: ['a roleplay', 'roleplays'],
  assessment: ['an assessment', 'assessments'],
  simulation: ['a simulation', 'simulations'],
  lti: ['an outside tool', 'outside tools'],
  scorm: PACKAGE,
  cmi5: PACKAGE,
};

const LIST = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const sameText = (one: string, other: string): boolean =>
  one.trim().toLowerCase() === other.trim().toLowerCase();
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * What is in a module, in one quiet line: the name of its only lesson, or the kinds of several, as
 * "Videos and a package". Null when that says nothing the row does not say already.
 */
export function moduleLine({ title, items }: CurriculumModule): string | null {
  const [first, ...others] = items;
  if (first === undefined) {
    return null;
  }
  if (others.length === 0) {
    return title !== null && sameText(title, first.name) ? null : first.name;
  }
  const words = items.map(({ kind, activity }) => WORDS[activity ?? kind]);
  const kinds = [...new Set(words)].map(
    (word) => word?.[words.filter((one) => one === word).length === 1 ? 0 : 1],
  );
  const known = kinds.filter((kind) => kind !== undefined);
  return known.length === kinds.length ? capital(LIST.format(known)) : null;
}
