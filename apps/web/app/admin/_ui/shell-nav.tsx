import type { ShellNavEntry, ShellNavGroup, ShellNavItem } from '@open-lms/maker-ui';
import { AdminIcon } from './AdminIcon';
import { SECTION_CARDS } from './section-cards';
import type { ShellEntry, ShellGroup } from './shell-model';

const iconOf = (entry: ShellEntry) => <AdminIcon name={entry.icon} size={18} />;

const toItem = (entry: ShellEntry): ShellNavItem => ({
  key: entry.key,
  label: entry.label,
  href: entry.path,
  icon: iconOf(entry),
});

function toCard(page: ShellEntry): ShellNavItem {
  const card = SECTION_CARDS[page.key];
  return { ...toItem(page), description: card?.line ?? page.summary, image: card?.photo };
}

/** A section opens as a panel of its pages; with one page to open, it is a link to that page. */
function toNavEntry(entry: ShellEntry): ShellNavEntry {
  const [first, ...more] = entry.tabs ?? [];
  if (!first) {
    return toItem(entry);
  }
  if (more.length === 0) {
    return { ...toItem(entry), key: first.key };
  }
  return {
    key: entry.key,
    label: entry.label,
    icon: iconOf(entry),
    items: [first, ...more].map(toCard),
  };
}

/** The menu as the design system's shell takes it. */
export const toNav = (groups: readonly ShellGroup[]): ShellNavGroup[] =>
  groups.map((group) => ({
    key: group.key,
    // One group needs no heading: it would only repeat the menu's own name.
    label: groups.length > 1 ? group.label : undefined,
    items: group.entries.map(toNavEntry),
  }));
