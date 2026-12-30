import { companySlug, setupAddress, webUrl } from './address.ts';

export type Site = { address: string; name?: string; icon?: string | null; color?: string };

const validColor = (value: unknown) =>
  isText(value) && /^#[\da-f]{6}$/i.test(value) ? { color: value } : {};

const isText = (value: unknown): value is string => typeof value === 'string';

function cleanName(value: unknown) {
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

/** None when the company took it away. The last one stays when the answer makes no sense. */
function nextIcon(base: string, site: Site, icon: unknown) {
  if (icon === null) {
    return null;
  }
  return (isText(icon) && validIcon(base, new URL(base).origin + icon)) || site.icon;
}

type Look = { name?: unknown; icon?: unknown; colors?: { main?: unknown } | null };

export function publicLook(site: Site, raw: Look | null): Site {
  const base = companyBase(site.address);
  const name = displayName(raw?.name, site.address);
  if (!base || !name) {
    return site;
  }
  return {
    address: site.address,
    name,
    icon: nextIcon(base, site, raw?.icon),
    ...validColor(raw?.colors?.main),
  };
}

export function restoreSite(json: string | null): Site | null {
  try {
    const site = JSON.parse(json ?? 'null');
    const address = setupAddress(site?.address);
    if (!address) {
      return null;
    }
    const base = companyBase(address);
    return {
      address,
      name: site.name === address ? address : cleanName(site.name),
      icon: site.icon === null ? null : base && validIcon(base, site.icon),
      ...validColor(site.color),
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
  return !slug || (companySlug(page.pathname) ?? active) === slug;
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
