import type { Permission } from '@open-lms/contracts';
import type { MakerIconName } from '@open-lms/maker-ui';
import { MODULE_ENTRIES } from './extensions';
import { SETTINGS_ENTRIES } from './settings-entries';
import { SETTINGS_PATH, type SettingsTabKey } from './settings-tabs';

/** A design-system glyph, or one of the few the admin area draws itself (see `_ui/AdminIcon`). */
export type AdminOwnIconName =
  | 'bell'
  | 'orgTree'
  | 'cog'
  | 'bars'
  | 'bookOpen'
  | 'books'
  | 'award'
  | 'shieldCheck'
  | 'building'
  | 'lock'
  | 'signOut'
  | 'sparkle'
  | 'talk'
  | 'plug'
  | 'chip'
  | 'openOut'
  | 'send';
export type AdminIconName = MakerIconName | AdminOwnIconName;

export interface AdminMenuEntry {
  /** Stable name; the page at `path` declares itself with it: `adminPage('<key>', ...)`. */
  key: string;
  label: string;
  /** The page's address, under `/admin`. */
  path: string;
  icon: AdminIconName;
  /** Who sees the entry and may open its page. Null: anyone with some admin access. */
  permission: Permission | null;
  /** `unit`: a person who holds `permission` over some unit, not only across the organisation, may open it. */
  over?: 'unit';
  /** Set on a page that sits under one rail item, such as the settings pages. */
  section?: AdminSectionKey;
  /** The Settings tab that lists the page. */
  tab?: SettingsTabKey;
  /** The page's name in that list, where the tab around it already says the rest. */
  rowLabel?: string;
  /** Opened from the person's own picture, so the menu does not list it. */
  fromPicture?: true;
  /** One line on what the section is for. */
  summary: string;
}

export interface AdminMenuGroup {
  key: string;
  label: string;
  entries: readonly AdminMenuEntry[];
}

export const ADMIN_HOME = '/admin';

export type AdminSectionKey = 'settings';

/** A rail item that holds several pages. It is shown when the person may open one of them. */
export interface AdminSection {
  key: AdminSectionKey;
  label: string;
  /** The address its pages sit under. */
  path: string;
  icon: AdminIconName;
  summary: string;
}

export const ADMIN_SECTIONS: Readonly<Record<AdminSectionKey, AdminSection>> = {
  settings: {
    key: 'settings',
    label: 'Settings',
    path: SETTINGS_PATH,
    icon: 'cog',
    summary: 'Your company, sign-in, AI and connections.',
  },
};

/**
 * Where a section with these pages starts: its own address, which lists them, or the page itself
 * when it is the only one. Null without a page.
 */
export function sectionPathOf(
  section: AdminSectionKey,
  pages: readonly { path: string }[],
): string | null {
  const [first, second] = pages;
  return first && second ? ADMIN_SECTIONS[section].path : (first?.path ?? null);
}

const MANAGE_COURSES = 'courses.manage';

const CORE_ENTRIES: readonly AdminMenuEntry[] = [
  {
    key: 'overview',
    label: 'Home',
    path: ADMIN_HOME,
    icon: 'home',
    permission: null,
    summary: 'Where the admin area starts.',
  },
  {
    key: 'courses',
    label: 'Courses',
    path: '/admin/courses',
    icon: 'bookOpen',
    permission: MANAGE_COURSES,
    summary: 'The courses your people take, and the lessons in them.',
  },
  {
    key: 'library',
    label: 'Library',
    path: '/admin/courses/library',
    icon: 'books',
    permission: MANAGE_COURSES,
    summary: 'The videos, web pages, coaches and roleplays you can put in a course.',
  },
  {
    key: 'calendar',
    label: 'Calendar',
    path: '/admin/calendar',
    icon: 'calendar',
    permission: MANAGE_COURSES,
    summary: 'Your own events, beside the days courses are due.',
  },
  {
    key: 'people',
    label: 'People',
    path: '/admin/people',
    icon: 'users',
    permission: 'people.read',
    over: 'unit',
    summary: 'Add people, put them in groups, turn accounts on and off.',
  },
  {
    key: 'organisation',
    label: 'Teams',
    path: '/admin/organisation',
    icon: 'orgTree',
    permission: 'people.read',
    over: 'unit',
    summary: 'See how teams fit inside other teams, who belongs to each team and who manages it.',
  },
  {
    key: 'analytics',
    label: 'Analytics',
    path: '/admin/analytics',
    icon: 'bars',
    permission: 'progress.read',
    over: 'unit',
    summary: 'Who is learning what, and how far they are.',
  },
  {
    key: 'roles',
    label: 'Roles',
    path: '/admin/roles',
    icon: 'shieldCheck',
    permission: 'roles.manage',
    summary: 'Who is an admin, a creator, a manager or an auditor.',
  },
  {
    key: 'brand',
    label: 'Brand',
    path: '/admin/brand',
    icon: 'palette',
    permission: 'org.manage',
    summary: 'How the learning site looks to your people.',
  },
  ...SETTINGS_ENTRIES,
];

/** The whole admin menu. The shell, the guard and the home page all read this one list. */
export const ADMIN_MENU: readonly AdminMenuGroup[] = [
  { key: 'administration', label: 'Administration', entries: CORE_ENTRIES },
  { key: 'modules', label: 'More', entries: MODULE_ENTRIES },
];

export const entriesOf = (menu: readonly AdminMenuGroup[]): AdminMenuEntry[] =>
  menu.flatMap((group) => [...group.entries]);

/** The entry a page declared itself with. An unknown key is a mistake in the page, so it throws. */
export function entryByKey(
  key: string,
  menu: readonly AdminMenuGroup[] = ADMIN_MENU,
): AdminMenuEntry {
  const entry = entriesOf(menu).find((candidate) => candidate.key === key);
  if (!entry) {
    throw new Error(`No admin menu entry has the key "${key}".`);
  }
  return entry;
}
