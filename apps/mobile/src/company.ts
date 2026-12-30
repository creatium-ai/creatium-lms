import { companySlug, learnerEntry, pageSlug, setupAddress, webUrl } from './address.ts';

export type Site = { address: string; name?: string; icon?: string | null; color?: string };

const isText = (value: unknown): value is string => typeof value === 'string';

export function cleanName(value: unknown) {
  if (!isText(value)) {
    return;
  }
  const name = value.trim();
  if (name && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]|:\/\/|^www\.|\S@\S+\.\S/iu.test(name)) {
    return [...name].slice(0, 60).join('').trimEnd();
  }
}

export function companyBase(address: string) {
  const { origin, pathname } = new URL(address);
  const slug = companySlug(pathname);
  if (slug) {
    return origin + '/learner-api/companies/' + slug;
  }
}

export function learnerAddress(address: string) {
  const path = '/learner';
  return new URL(address).pathname.endsWith(path) ? address : address.replace(/\/$/, '') + path;
}

export function openingIcon(site: Site) {
  const base = companyBase(site.address);
  return base && site.icon === undefined ? base + '/icon' : site.icon;
}

function validIcon(base: string, icon: unknown) {
  const prefix = base + '/icon?v=';
  if (
    isText(icon) &&
    icon.startsWith(prefix) &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(icon.slice(prefix.length))
  ) {
    return icon;
  }
}

function displayName(value: unknown, address: string) {
  if (!isText(value) || /[\p{Cc}\p{Cs}]/u.test(value)) {
    return;
  }
  const name = value.trim();
  if (name && name.length <= 80) {
    return cleanName(name) ?? address;
  }
}

/** Dark enough for our light words on it, and for its own words on our light pages. */
function isDark(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  // 4.5 to 1 against #FDFBF7.
  return 1.0159 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5;
}

function brandColor(color: unknown) {
  return isText(color) && /^#[\da-f]{6}$/i.test(color) && isDark(color) ? { color } : {};
}

type Look = { name?: unknown; icon?: unknown; colors?: { main?: unknown } | null };

export function publicLook(site: Site, raw: Look | null) {
  const base = companyBase(site.address);
  const name = displayName(raw?.name, site.address);
  if (!base || !name) {
    return site;
  }
  const icon = raw?.icon;
  const path = isText(icon) ? new URL(base).origin + icon : undefined;
  return {
    address: site.address,
    name,
    ...brandColor(raw?.colors?.main),
    icon: icon === null ? null : (validIcon(base, path) ?? site.icon),
  };
}

export function restoreSite(json: string | null): (Site & { entry?: string }) | null {
  try {
    const site = JSON.parse(json ?? 'null');
    const address = setupAddress(site?.address);
    if (!address) {
      return null;
    }
    const base = companyBase(address);
    const entry = learnerEntry(address, site.entry);
    return {
      ...(entry && { entry }),
      address,
      name: site.name === address ? address : cleanName(site.name),
      ...brandColor(site.color),
      icon: site.icon === null ? null : base && validIcon(base, site.icon),
    };
  } catch {
    return null;
  }
}

/** A shared home needs the address from the account's active LMS row. */
export function pageCompany(site: Site, url: string, active?: string) {
  const home = new URL(site.address);
  const slug = companySlug(home.pathname);
  const page = webUrl(url);
  if (!page || page.origin !== home.origin) {
    return false;
  }
  return !slug || (pageSlug(page.pathname) ?? active) === slug;
}

export function pageName(site: Site, url: string, title: string) {
  const page = webUrl(url);
  if (
    !page ||
    page.origin !== new URL(site.address).origin ||
    /^\/(?:account|admin|auth|sign-in|sign-up)(?:\/|$)/.test(page.pathname)
  ) {
    return;
  }
  return title?.includes(' · ') ? cleanName(title.split(' · ').at(-1)) : undefined;
}
