import { CATALOG_PATH, CATALOG_TITLE, INBOX_PATH, LEARNER_HOME } from '../_ui/routes';
import type { Section } from './types';

/** The learner menu. Every theme draws these same items, in its own way. */
export interface MenuItem {
  section: Section;
  label: string;
  href: string;
}

export const catalogItem: MenuItem = {
  section: 'catalog',
  label: CATALOG_TITLE,
  href: CATALOG_PATH,
};

export function menuFor(menu: readonly MenuItem[], hasCatalog?: boolean) {
  return hasCatalog ? menu : menu.filter(({ section }) => section !== catalogItem.section);
}

/** The menu, unless a theme has its own. */
export const NAVIGATION: readonly MenuItem[] = [
  { section: 'home', label: 'Home', href: LEARNER_HOME },
  { section: 'courses', label: 'Courses', href: '/courses' },
  catalogItem,
  { section: 'progress', label: 'Progress', href: '/analytics' },
];

const SUBPAGE = 'true';
export interface OpenSection {
  section: Section;
  /** For `aria-current`: the page itself, or `true` for a page opened from that menu item. */
  current: 'page' | typeof SUBPAGE;
}

/**
 * Which menu item an address belongs to. Skills open from the home. Settings opens from
 * the account menu, so it marks nothing here.
 */
export function openSection(
  pathname: string,
  menu: readonly MenuItem[] = NAVIGATION,
): OpenSection | null {
  if (pathname === INBOX_PATH) {
    return null;
  }
  if (pathname.startsWith('/skills/')) {
    return { section: 'home', current: SUBPAGE };
  }
  const found =
    menu.find(({ href }) => pathname === href) ??
    menu.find(({ href }) => pathname.startsWith(`${href}/`));
  return found
    ? { section: found.section, current: found.href === pathname ? 'page' : SUBPAGE }
    : null;
}
