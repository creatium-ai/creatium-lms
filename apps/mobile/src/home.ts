import { setupChoice } from './address.ts';
import type { Site } from './company.ts';

export type Home = { site: Site | null; opened: boolean; pending?: string };
export const empty: Home = { site: null, opened: false };

export function recovery(
  home: Home,
  work: string | null,
  forget: () => void,
  setHome: (home: Home) => void,
) {
  if (work && home.site?.address.replace(/\/$/, '') === work.replace(/\/$/, '')) {
    return;
  }
  return {
    label: work ? 'Use my work email' : 'Scan another code',
    onPress() {
      if (home.opened) {
        forget();
      }
      setHome(choose(empty, work, work));
    },
  };
}

export function choose(home: Home, address: string | null, work: string | null): Home {
  if (!address || home.pending) {
    return home;
  }
  const choice = setupChoice(home.site?.address, address, work);
  if (choice === 'keep') {
    return home;
  }
  return choice === 'open' ? { site: { address }, opened: false } : { ...home, pending: address };
}

export function decide({ site, opened, pending }: Home, open: boolean): Home {
  return open && pending ? { site: { address: pending }, opened: false } : { site, opened };
}

export function update(home: Home, next: Site, opened = false): Home {
  if (home.site?.address !== next.address) {
    return home;
  }
  if (opened && home.opened && (!next.name || home.site.name)) {
    return home;
  }
  return { ...home, site: { ...home.site, ...next }, opened: home.opened || opened };
}
