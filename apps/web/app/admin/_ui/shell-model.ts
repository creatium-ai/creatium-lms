import type { ShellLayout } from '@open-lms/maker-ui';
import { ADMIN_HOME, type AdminIconName } from '../_menu/menu';

/** Everything the shell draws, as plain data the server hands to the browser. */
export interface ShellData {
  person: ShellPerson;
  groups: readonly ShellGroup[];
  signOutPath: string | null;
  /** The layout to draw before the browser has measured itself. */
  initialLayout: ShellLayout;
}

export interface ShellPerson {
  name: string;
  email: string;
  /** Role names as shown to people, such as "Admin". */
  roles: readonly string[];
}

export interface ShellEntry {
  key: string;
  label: string;
  path: string;
  icon: AdminIconName;
  summary: string;
  /** A section's pages. The menu opens them as a panel; Home links to the first. */
  tabs?: readonly ShellEntry[];
}

export interface ShellPage {
  key: string;
  path: string;
}

export interface ShellGroup {
  key: string;
  label: string;
  entries: readonly ShellEntry[];
}

export const MAIN_ID = 'admin-main';
export const LAYOUT_COOKIE = 'lms_shell_layout';
export const SHELL_LAYOUTS: readonly ShellLayout[] = ['phone', 'rail', 'full'];

// The admin home sits above every page, so only its own address marks it as current.
const within = (pathname: string, path: string): boolean =>
  pathname === path || (path !== ADMIN_HOME && pathname.startsWith(`${path}/`));

type MenuPlace = ShellPage & { tabs?: readonly ShellPage[] };

/** The one with the longest path that the address sits under. */
function closestTo<T extends ShellPage>(pathname: string, pages: readonly T[]): T | undefined {
  return pages
    .filter((page) => within(pathname, page.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
}

/** The entry the address belongs to, a section's pages included. */
export function activeKeyFor(pathname: string, entries: readonly MenuPlace[]): string | undefined {
  const pages = entries.flatMap(({ key, path, tabs = [] }) =>
    [path, ...tabs.map((tab) => tab.path)].map((own) => ({ key, path: own })),
  );
  return closestTo(pathname, pages)?.key;
}

/** The page the address belongs to: inside a section, that page and not the section. */
export function activePageKeyFor(
  pathname: string,
  entries: readonly MenuPlace[],
): string | undefined {
  return closestTo(
    pathname,
    entries.flatMap((entry) => entry.tabs ?? [entry]),
  )?.key;
}

const YEAR_SECONDS = 31_536_000;

/** Remembers a display choice for the next visit. It decides what is drawn, never what is allowed. */
export function rememberChoice(name: string, value: string): void {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/admin; max-age=${YEAR_SECONDS}; samesite=lax`;
}
