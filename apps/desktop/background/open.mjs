import { pageOf, navigateTo } from '../chrome/page.mjs';
import { URL } from 'node:url';
import { destination, siteAddress } from '../address.mjs';
import { learner } from './link.mjs';
import { cookieCompany } from './reader.mjs';
import { companyCookie, confirmPage, homeUrl, pageCompany, validId } from './company.mjs';

function current(sites, site) {
  const address = site.data.address;
  return siteAddress(address) === address && sites.get(address) === site;
}

async function matchesCookie(site, target, company, page) {
  const cookie = await companyCookie(site.session, target.href);
  if (cookie !== undefined) {
    return cookie === company;
  }
  // A closed window can open its saved home. Check the server there before following the link.
  if (!page) {
    return true;
  }
  if (!(await confirmPage(page, target.origin, company))) {
    return false;
  }
  const latest = await companyCookie(site.session, target.href);
  return latest === undefined || latest === company;
}

function needsHome(data, page, id, cookie) {
  const home = data.homeId ?? data.id;
  if (validId(home)) {
    return (id && id !== home) || (cookie !== undefined && cookie !== home);
  }
  // An unverified public home can only be reopened at its original address.
  return (
    (id && cookie !== undefined && cookie !== id) ||
    (data.publicName && page.getURL() !== data.address)
  );
}

export async function returnHome(site, win) {
  const { data } = site;
  const page = pageOf(win);
  const origin = new URL(data.address).origin;
  if (win.isDestroyed() || destination(origin, page.getURL()) !== 'inside') {
    return;
  }
  const frame = page.mainFrame;
  const [id, cookie] = await Promise.all([
    pageCompany(page).catch(() => undefined),
    cookieCompany(site).catch(() => undefined),
  ]);
  if (
    site.window !== win ||
    win.isDestroyed() ||
    page.mainFrame !== frame ||
    page.isLoadingMainFrame()
  ) {
    return;
  }
  if (needsHome(data, page, id, cookie)) {
    await navigateTo(win, homeUrl(data)).catch(() => {});
  }
}

async function matchesWindow(site, win, target, company) {
  const page = pageOf(win);
  if (destination(target.origin, page.getURL()) !== 'inside' || page.isLoadingMainFrame()) {
    return false;
  }
  const frame = page.mainFrame;
  const id = await pageCompany(page);
  return (
    id === company &&
    (await matchesCookie(site, target, company, page)) &&
    !win.isDestroyed() &&
    page.mainFrame === frame &&
    !page.isLoadingMainFrame() &&
    destination(target.origin, page.getURL()) === 'inside'
  );
}

export async function openSaved(sites, site, route, actions, company) {
  if (!site) {
    actions.select();
    return false;
  }
  if (!current(sites, site) || (route && !learner.test(route))) {
    return false;
  }
  if (route) {
    const expected = company ?? site.data.homeId ?? site.data.id;
    return follow(sites, site, new URL(route, site.data.address), expected, actions);
  }
  if (await actions.connect(site.data.address)) {
    actions.select();
    return false;
  }
  return true;
}

async function follow(sites, site, target, expected, actions) {
  // A warning handles the link here, so the protocol handler skips its browser fallback.
  const warn = async (message = 'This page belongs to another company.') => {
    if (current(sites, site)) {
      await actions.warn(message);
    }
    return true;
  };
  if (!validId(expected)) {
    return warn('Sign in to your LMS first.');
  }
  if (!site.window && !(await matchesCookie(site, target, expected).catch(() => false))) {
    return warn();
  }
  if (!current(sites, site) || (await actions.connect(site.data.address))) {
    return false;
  }
  const win = site.window;
  if (!win) {
    return false;
  }
  if (!(await matchesWindow(site, win, target, expected).catch(() => false))) {
    return warn();
  }
  if (site.window !== win || !current(sites, site)) {
    return false;
  }
  return navigate(win, target, expected, warn);
}

// The LMS can send a course to another company by HTTP or from the loaded page.
async function navigate(win, target, company, warn) {
  const page = pageOf(win);
  let blocked;
  const redirect = (event) => {
    const url = new URL(event.url);
    if (event.isMainFrame && url.pathname === '/account/lms/open') {
      event.preventDefault();
      blocked ??= warn();
    }
  };
  const course = (event) => {
    if (page.getURL() === target.href && new URL(event.url).searchParams.has('course')) {
      redirect(event);
    }
  };
  const clear = () => page.off('will-navigate', course);
  page.on('will-redirect', redirect);
  page.on('will-navigate', course);
  try {
    // Let the LMS check the requested company again when it receives the request.
    await navigateTo(win, target.href, { extraHeaders: 'x-lms-page-company: ' + company + '\r\n' });
    page.once('did-navigate', clear);
    return blocked ?? true;
  } catch {
    clear();
    return blocked ?? false;
  } finally {
    page.off('will-redirect', redirect);
  }
}
