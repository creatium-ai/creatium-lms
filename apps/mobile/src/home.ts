import { companyHome, companySlug, setupChoice } from './address.ts';
import { companyBase, learnerAddress, type Site } from './company.ts';

export type Home = {
  site: Site | null;
  opened: boolean;
  pending?: string;
  checking?: string;
  active?: string;
  restoring?: boolean;
  recheck?: boolean;
  discard?: boolean;
  /** Keep the old WebView mounted even when both entries are identical. */
  slot?: number;
  entry?: string;
  previousEntry?: string;
  previousRecheck?: boolean;
  attempt?: number;
  failed?: boolean;
  /** What the pages of a trial said about their company. */
  loaded?: boolean;
  /** The LMS in use before this trial. It stays until the new one opens. */
  previous?: Site;
};
export const empty: Home = { site: null, opened: false };

function previousHome(home: Home) {
  const previous = (home.opened && home.site) || home.previous;
  const previousEntry = home.opened ? home.entry : home.previousEntry;
  return {
    ...(previous && { previous }),
    ...((home.recheck || home.previousRecheck) && { previousRecheck: true }),
    ...(previousEntry && { previousEntry }),
  };
}

function trial(home: Home, entry: string): Home {
  const address = companyHome(entry);
  const slot = (home.slot ?? 0) + Number(home.opened);
  return {
    site: { address },
    opened: false,
    ...(entry !== address && { entry }),
    ...previousHome(home),
    ...(slot && { slot }),
    ...(home.active && { active: home.active }),
  };
}

export function retrySetup(home: Home): Home {
  if (home.recheck && home.failed) {
    return { ...home, failed: false };
  }
  if (!home.site || home.opened) {
    return home;
  }
  const next = home.restoring
    ? { ...home, failed: false }
    : trial(home, home.entry ?? home.site.address);
  return { ...next, attempt: (home.attempt ?? 0) + 1 };
}

function resume({ previous, previousEntry, previousRecheck, slot }: Home): Home {
  if (!previous) {
    return empty;
  }
  return {
    site: previous,
    ...(previousRecheck && { recheck: true }),
    opened: true,
    ...(previousEntry && { entry: previousEntry }),
    ...(slot && slot > 1 && { slot: slot - 1 }),
  };
}

function needsAccountCheck(home: Home, address: string) {
  return (
    home.opened &&
    home.site &&
    companyBase(companyHome(address)) &&
    new URL(home.site.address).origin === new URL(address).origin
  );
}

/** Both views share the cookie. Reopen the old company before showing its page. */
export function cancel(home: Home): Home {
  const old = resume(home);
  if (!old.site || !home.site || old.recheck) {
    return old;
  }
  if (!home.active) {
    // Without the account row we cannot tell which company the old page belongs to.
    if (needsAccountCheck(old, home.site.address)) {
      return { ...trial(empty, old.entry ?? old.site.address), slot: (home.slot ?? 0) + 1 };
    }
    return old;
  }
  const { origin } = new URL(old.site.address);
  return {
    ...trial(home, origin + '/' + home.active),
    entry: origin + '/account/lms/open?address=' + home.active + '&to=%2Flearner',
    restoring: true,
  };
}

function sameHome(site: Site | null | undefined, address: string) {
  return site && learnerAddress(site.address) === learnerAddress(address);
}

function select(home: Home, address: string, work: string | null, current?: string) {
  const choice = setupChoice(current && learnerAddress(current), learnerAddress(address), work);
  if (choice === 'keep') {
    return home;
  }
  return choice === 'open' ? trial(home, address) : { ...home, pending: address };
}

function switching(home: Home, offline: boolean) {
  return home.pending || home.checking || (offline && home.site);
}

export function choose(
  home: Home,
  address: string | null,
  work: string | null,
  offline = false,
): Home {
  if (!address || switching(home, offline)) {
    return home;
  }
  if (sameHome(home.previous, address)) {
    return cancel(home);
  }
  if (needsAccountCheck(home, address)) {
    return { ...home, checking: address };
  }
  return select(home, address, work, home.site?.address);
}

export function checked(
  { checking, ...home }: Home,
  slug: string | undefined,
  work: string | null,
  offline = false,
): Home {
  if (!checking || !home.site || offline) {
    return home;
  }
  const saved = companySlug(new URL(home.site.address).pathname);
  if (slug && slug === saved && sameHome(home.site, checking)) {
    return home;
  }
  return select({ ...home, active: slug }, checking, work);
}

export function decide({ pending, ...home }: Home, open: boolean, offline = false): Home {
  if (open && pending && !(offline && home.site)) {
    return trial(home, pending);
  }
  const { active: _active, ...current } = home;
  return home.opened ? current : home;
}

function settle({ previous, previousEntry, previousRecheck, active, ...home }: Home): Home {
  return home.opened || !previous
    ? home
    : { ...home, previous, previousEntry, previousRecheck, active };
}

function openTrial(home: Home, next: Site, page: boolean, offline?: boolean): Home {
  if (offline || home.failed) {
    return home;
  }
  if (home.restoring) {
    return page ? resume(home) : home;
  }
  if (!companyBase(next.address)) {
    return settle({ ...home, site: next, opened: page });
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
    return openTrial(home, next, page, offline);
  }
  if (page && (!next.name || home.site.name)) {
    return home;
  }
  return { ...home, site: page ? { ...home.site, ...next } : next };
}
