import { companyHome, setupChoice } from './address.ts';
import { companyBase, type Site } from './company.ts';

export type Home = {
  site: Site | null;
  opened: boolean;
  pending?: string;
  entry?: string;
  previousEntry?: string;
  attempt?: number;
  failed?: boolean;
  /** What the pages of a trial said about their company. */
  loaded?: boolean;
  /** The LMS in use before this trial. It stays until the new one opens. */
  previous?: Site;
};
export const empty: Home = { site: null, opened: false };

function trial(home: Home, entry: string): Home {
  const address = companyHome(entry);
  const previous = (home.opened && home.site) || home.previous;
  const previousEntry = home.opened ? home.entry : home.previousEntry;
  return {
    site: { address },
    opened: false,
    ...(entry !== address && { entry }),
    ...(previous && { previous }),
    ...(previousEntry && { previousEntry }),
  };
}

export function retrySetup(home: Home): Home {
  if (!home.site || home.opened) {
    return home;
  }
  return { ...trial(home, home.entry ?? home.site.address), attempt: (home.attempt ?? 0) + 1 };
}

/** Back to the LMS in use before the trial, or to the first screen. */
export function cancel({ previous, previousEntry }: Home): Home {
  return previous
    ? { site: previous, opened: true, ...(previousEntry && { entry: previousEntry }) }
    : empty;
}

export function choose(home: Home, address: string | null, work: string | null): Home {
  if (!address || home.pending) {
    return home;
  }
  if (address === (home.previousEntry ?? home.previous?.address)) {
    return cancel(home);
  }
  const choice = setupChoice(home.entry ?? home.site?.address, address, work);
  if (choice === 'keep') {
    return home;
  }
  return choice === 'open' ? trial(home, address) : { ...home, pending: address };
}

export function decide({ pending, ...home }: Home, open: boolean): Home {
  return open && pending ? trial(home, pending) : home;
}

function settle({ previous, previousEntry, ...home }: Home): Home {
  return home.opened || !previous ? home : { ...home, previous, previousEntry };
}

function companyTrial(home: Home, next: Site, page: boolean, offline?: boolean): Home {
  if (offline || home.failed) {
    return home;
  }
  // Only the public look can supply a trial's name. A missing page also has a title.
  const site = page ? home.site : next;
  const loaded = page || home.loaded;
  // Someone signed in elsewhere is sent on to their own company, which is not this one.
  return settle({ ...home, site, loaded, opened: loaded === true && !!site?.name });
}

export function update(home: Home, next: Site, page = false, offline?: boolean): Home {
  if (home.site?.address !== next.address) {
    return home;
  }
  if (!home.opened) {
    return companyBase(next.address)
      ? companyTrial(home, next, page, offline)
      : settle({ ...home, site: next, opened: !!page });
  }
  if (page && (!next.name || home.site.name)) {
    return home;
  }
  return { ...home, site: { ...home.site, ...next } };
}
