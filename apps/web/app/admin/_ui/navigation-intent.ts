let version = 0;

/** A same-tab navigation may already be pending while the current screen is still mounted. */
export function noteAdminNavigation(href?: string): void {
  const next = href === undefined ? null : new URL(href, location.href);
  if (next === null || next.pathname !== location.pathname || next.search !== location.search) {
    version += 1;
  }
}

export const adminNavigationVersion = (): number => version;
