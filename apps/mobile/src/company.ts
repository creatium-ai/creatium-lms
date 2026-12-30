import { companySlug, setupAddress, webUrl } from './address.ts';

export type Site = { address: string; name?: string; icon?: string | null };

function cleanName(value: unknown) {
  if (typeof value !== 'string') {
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
    typeof icon === 'string' &&
    icon.startsWith(prefix) &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(icon.slice(prefix.length))
  ) {
    return icon;
  }
}

export function publicLook(site: Site, raw: { name?: unknown; icon?: unknown } | null) {
  const base = companyBase(site.address);
  const name = cleanName(raw?.name);
  if (!base || !name) {
    return site;
  }
  const url = new URL(base);
  const icon = validIcon(base, typeof raw?.icon === 'string' ? url.origin + raw.icon : undefined);
  return { address: site.address, name, icon: raw?.icon === null ? null : (icon ?? site.icon) };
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
      name: cleanName(site.name),
      icon: site.icon === null ? null : base && validIcon(base, site.icon),
    };
  } catch {
    return null;
  }
}

/** Which company a loaded page belongs to: true on the company's own address, else the name in its title. */
export function pageCompany(site: Site, url: string, title: string): string | boolean {
  const slug = companySlug(new URL(site.address).pathname);
  const page = webUrl(url);
  if (!slug || (page && companySlug(page.pathname) === slug)) {
    return true;
  }
  return pageName(site, url, title) ?? false;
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
