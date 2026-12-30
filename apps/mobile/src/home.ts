import { setupChoice } from './address.ts';
import { companyBase, type Site } from './company.ts';

export type Home = { site: Site | null; opened: boolean; pending?: string; loaded?: boolean };
export const empty: Home = { site: null, opened: false };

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

export function decide({ pending, ...home }: Home, open: boolean): Home {
  return open && pending ? { site: { address: pending }, opened: false } : home;
}

function companyTrial(home: Home, next: Site, page: boolean, offline?: boolean): Home {
  if (offline) {
    return home;
  }
  // Only the public look can supply a trial's name. A missing page also has a title.
  const site = page ? home.site : next;
  const loaded = page || !!home.loaded;
  return { ...home, site, loaded, opened: loaded && !!site?.name };
}

export function update(home: Home, next: Site, page = false, offline?: boolean): Home {
  if (home.site?.address !== next.address) {
    return home;
  }
  if (!home.opened) {
    return companyBase(next.address)
      ? companyTrial(home, next, page, offline)
      : { ...home, site: next, opened: page };
  }
  if (page && (!next.name || home.site.name)) {
    return home;
  }
  return { ...home, site: { ...home.site, ...next } };
}
