import type { ShellLayout } from '@open-lms/maker-ui';
import type { Me } from '../../_api/me';
import { menuFor, ROLE_LABELS } from '../_menu/access';
import {
  ADMIN_MENU,
  ADMIN_SECTIONS,
  sectionPathOf,
  type AdminMenuEntry,
  type AdminMenuGroup,
} from '../_menu/menu';
import {
  SHELL_LAYOUTS,
  type ShellData,
  type ShellEntry,
  type ShellGroup,
} from '../_ui/shell-model';

export interface ShellOptions {
  signOutPath: string | null;
  initialLayout: ShellLayout;
  /** Only when the API allows email settings on this install. */
  mailAvailable?: boolean;
  menu?: readonly AdminMenuGroup[];
}

const MOBILE_HINT = '?1';
const MOBILE_USER_AGENT = /Mobi/;

export interface BrowserHints {
  /** The `sec-ch-ua-mobile` header, which only some browsers send. */
  mobileHint: string | null;
  userAgent: string | null;
}

function looksLikePhone({ mobileHint, userAgent }: BrowserHints): boolean {
  return mobileHint === null ? MOBILE_USER_AGENT.test(userAgent ?? '') : mobileHint === MOBILE_HINT;
}

/**
 * The layout for the first paint: the one remembered, else phone for a phone, else the rail.
 * The admin shell is never the wide sidebar, so a remembered "full" draws the rail.
 */
export function initialLayoutFrom(
  remembered: string | undefined,
  hints: BrowserHints,
): ShellLayout {
  const known = SHELL_LAYOUTS.find((layout) => layout === remembered);
  if (known) {
    return known === 'full' ? 'rail' : known;
  }
  return looksLikePhone(hints) ? 'phone' : 'rail';
}

const toEntry = ({
  key,
  label,
  path,
  icon,
  summary,
  tab,
  rowLabel,
}: AdminMenuEntry): ShellEntry => ({
  key,
  label,
  path,
  icon,
  summary,
  ...(tab ? { tab } : {}),
  ...(rowLabel ? { rowLabel } : {}),
});

// A section's pages become one rail item, where the first of them stood, holding them all.
function toEntries(entries: readonly AdminMenuEntry[]): ShellEntry[] {
  const drawn: ShellEntry[] = [];
  for (const entry of entries.filter(({ fromPicture }) => !fromPicture)) {
    if (!entry.section) {
      drawn.push(toEntry(entry));
      continue;
    }
    const { key, label, icon, summary } = ADMIN_SECTIONS[entry.section];
    if (drawn.every((candidate) => candidate.key !== key)) {
      const pages = entries.filter(({ section }) => section === entry.section).map(toEntry);
      const path = sectionPathOf(entry.section, pages) ?? entry.path;
      drawn.push({ key, label, path, icon, summary, pages });
    }
  }
  return drawn;
}

const toGroups = (menu: readonly AdminMenuGroup[]): ShellGroup[] =>
  menu.map(({ key, label, entries }) => ({ key, label, entries: toEntries(entries) }));

/** The name to greet a person by: their display name, else their email. */
export const nameOf = (me: Me): string => me.displayName?.trim() || me.email;

/** What the shell draws for this person: their menu, and who they are. */
export function shellData(me: Me, options: ShellOptions): ShellData {
  const { signOutPath, initialLayout, menu = ADMIN_MENU } = options;
  // Two of the roles share a name.
  const roles = [...new Set(me.roles.map((role) => ROLE_LABELS[role]))];
  return {
    person: { name: nameOf(me), email: me.email, roles, manyLms: me.manyLms, support: me.support },
    groups: toGroups(menuFor(me, menu, options.mailAvailable)),
    signOutPath,
    initialLayout,
  };
}
