import { learnerEntry, setupAddress } from './address.ts';
import { companyBase, restoreSite } from './company.ts';
import { empty, type Home } from './home.ts';

export function restoreHome(json: string | null): Home {
  const saved = restoreSite(json);
  if (!saved) {
    return { ...empty, discard: json !== null };
  }
  const { entry, ...site } = saved;
  return { site, entry, opened: true, recheck: !!companyBase(site.address) };
}

export function savedHome(home?: Home) {
  if (home?.discard) {
    return null;
  }
  if (home?.opened && home.site) {
    const { address, name, icon, color } = home.site;
    if (setupAddress(address) === address) {
      return JSON.stringify({
        address,
        name,
        icon,
        color,
        entry: learnerEntry(address, home.entry),
      });
    }
  }
}

function discard(home: Home): Home {
  return { ...empty, discard: true, pending: home.pending ?? home.checking };
}

export function requireCheck(home: Home, address: string): Home {
  if (home.opened && home.site?.address === address) {
    return { ...home, recheck: true };
  }
  return home.previous?.address === address ? { ...home, previousRecheck: true } : home;
}

export function rechecked(home: Home, match: boolean, slug?: string): Home {
  if (!home.recheck) {
    return home;
  }
  if (match) {
    return { ...home, recheck: false };
  }
  return slug ? discard(home) : { ...home, failed: true };
}

export function lookFailed(home: Home, missing?: boolean): Home {
  if (!home.opened) {
    return { ...home, failed: true };
  }
  return missing ? discard(home) : home;
}
