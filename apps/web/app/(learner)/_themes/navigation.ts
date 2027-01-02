import { CALENDAR_PATH, COMMUNITY_PATH, INBOX_PATH, LEARNER_HOME, NOTES_PATH } from '../_ui/routes';
import type { LearnerPerson, Section } from './types';

/** The learner menu. Every theme draws these same items, in its own way. */
export interface MenuItem {
  section: Section;
  label: string;
  href: string;
}

/** The menu, unless a theme has its own. */
export const NAVIGATION: readonly MenuItem[] = [
  { section: 'home', label: 'Home', href: LEARNER_HOME },
  { section: 'courses', label: 'Courses', href: '/courses' },
  { section: 'progress', label: 'Progress', href: '/analytics' },
  { section: 'community', label: 'Community', href: COMMUNITY_PATH },
];

/** The menu of one person: Community is there only while the company has it on. */
export const menuFor = (
  person: LearnerPerson,
  menu: readonly MenuItem[] = NAVIGATION,
): readonly MenuItem[] =>
  menu.filter(({ section }) => section !== 'community' || person.hasCommunity === true);

const SUBPAGE = 'true';
export interface OpenSection {
  section: Section;
  /** For `aria-current`: the page itself, or `true` for a page opened from that menu item. */
  current: 'page' | typeof SUBPAGE;
}

/**
 * Which menu item an address belongs to. Skills open from the home, and the person's notes from
 * their courses. Settings and the calendar open from the account menu, so they mark nothing here.
 */
export function openSection(
  pathname: string,
  menu: readonly MenuItem[] = NAVIGATION,
): OpenSection | null {
  if (pathname === INBOX_PATH || pathname === CALENDAR_PATH) {
    return null;
  }
  if (pathname === NOTES_PATH) {
    return { section: 'courses', current: SUBPAGE };
  }
  if (pathname.startsWith('/skills/')) {
    return { section: 'home', current: SUBPAGE };
  }
  // The page of Community is under the home, and is no part of it: the longest address is the one.
  const [found] = menu
    .filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length);
  return found
    ? { section: found.section, current: found.href === pathname ? 'page' : SUBPAGE }
    : null;
}
