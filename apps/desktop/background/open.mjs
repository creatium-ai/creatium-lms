import { URL } from 'node:url';
import { siteAddress } from '../address.mjs';
import { learner } from './link.mjs';

function current(sites, site) {
  const address = site.data.address;
  return siteAddress(address) === address && sites.get(address) === site;
}

export async function openSaved(sites, site, route, connect, select) {
  if (!site) {
    select();
    return false;
  }
  if (!current(sites, site) || (route && !learner.test(route))) {
    return false;
  }
  if (await connect(site.data.address)) {
    if (!route) {
      select();
    }
    return false;
  }
  if (!route) {
    return true;
  }
  return navigate(sites, site, route);
}

async function navigate(sites, site, route) {
  if (!site.window || !current(sites, site) || !learner.test(route)) {
    return false;
  }
  const target = new URL(route, site.data.address);
  try {
    await site.window.loadURL(target.href);
    return true;
  } catch {
    return false;
  }
}
