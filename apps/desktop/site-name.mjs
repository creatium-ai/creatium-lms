import { webUrl } from './address.mjs';
import { pageOf } from './chrome/page.mjs';
import { name as fallback } from './brand.mjs';
import { URL } from 'node:url';

export function cleanName(value) {
  if (typeof value !== 'string') {
    return;
  }
  const name = value.trim();
  if (name && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]|:\/\/|^www\.|@/iu.test(name)) {
    return [...name].slice(0, 60).join('').trimEnd();
  }
}

export function companyPage(url, address) {
  const page = webUrl(url);
  if (
    page &&
    page.origin === URL.parse(address)?.origin &&
    !/^\/(?:account|auth|sign-in|sign-up)(?:\/|$)/.test(page.pathname)
  ) {
    return page;
  }
}

// Only learner titles carry a company name. Admin titles describe the admin area.
export function siteName(title, url, address) {
  const page = companyPage(url, address);
  if (!page || /^\/admin(?:\/|$)/.test(page.pathname)) {
    return;
  }
  if (typeof title !== 'string' || !title.includes(' · ')) {
    return;
  }
  return cleanName(title.split(' · ').at(-1));
}

/** @param {{address: string, name?: string}} site */
export function siteDetails({ address, name }) {
  const { host } = new URL(address);
  return { address, name: name || host, host };
}

export function siteLabel(data, sites) {
  const { name } = siteDetails(data);
  const shared = sites.some((other) => other !== data && siteDetails(other).name === name);
  return shared ? name + ' · ' + data.address : name;
}

// A saved company owns its shortcuts, but a learner can switch companies in the same view.
export function pageName(page, data) {
  return siteName(page.getTitle(), page.getURL(), data.address);
}

export function updateTitle(win, data) {
  const page = pageOf(win);
  const { origin, host } = new URL(data.address);
  if (URL.parse(page.getURL())?.origin !== origin) {
    return;
  }
  const name = pageName(page, data);
  win.setTitle(name ? name + ' · ' + host : host);
  return name;
}

export function watchName(win, data, commit) {
  const page = pageOf(win);
  const changed = () => {
    const name = updateTitle(win, data);
    if (!data.name && page.getURL() === data.address) {
      saveName(data, name, commit);
    }
  };
  page.on('did-finish-load', changed);
  page.on('did-navigate-in-page', changed);
  page.on('page-title-updated', changed);
  changed();
}

export function saveName(data, name, renamed) {
  if (!data.publicName && name && name !== fallback && name !== data.name) {
    data.name = name;
    renamed?.();
  }
}

export function pageLabel({ win, saved }) {
  if (!win) {
    return saved?.label();
  }
  const name = pageName(pageOf(win), saved.data);
  // Two saved companies can share a name. The label then adds the address.
  return name === saved.data.name ? saved.label() : name || siteDetails(saved.data).host;
}
