import { pageOf, navigateTo } from '../chrome/page.mjs';
import { URL } from 'node:url';
import { destination, siteAddress } from '../address.mjs';
import { learner } from './link.mjs';
import { pageName } from '../site-name.mjs';
import { validId } from './reader.mjs';

function current(sites, site) {
  const address = site.data.address;
  return siteAddress(address) === address && sites.get(address) === site;
}

async function matchesCookie(site, url, company) {
  const cookies = await site.session.cookies.get({ url, name: 'lms_company' });
  return cookies.length === 1 && cookies[0].value === company;
}

export async function pageCompany(page) {
  const id = await page.executeJavaScriptInIsolatedWorld(1001, [
    { code: "localStorage.getItem('lms_open')" },
  ]);
  return validId(id) ? id : undefined;
}

function switchedCompany(page, data, id) {
  if (id && data.homeId) {
    return id !== data.homeId;
  }
  const name = pageName(page, data);
  if (name && data.name && name !== data.name) {
    return true;
  }
  return id && data.id && id !== data.id;
}

export async function returnHome(site, win) {
  const { data } = site;
  const page = pageOf(win);
  const origin = new URL(data.address).origin;
  if (win.isDestroyed() || destination(origin, page.getURL()) !== 'inside') {
    return;
  }
  const frame = page.mainFrame;
  const id = await pageCompany(page).catch(() => undefined);
  if (
    site.window !== win ||
    win.isDestroyed() ||
    page.mainFrame !== frame ||
    page.isLoadingMainFrame()
  ) {
    return;
  }
  if (switchedCompany(page, data, id)) {
    await navigateTo(win, data.address).catch(() => {});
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
    (await matchesCookie(site, target.href, company)) &&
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
  if (!site.window && !(await matchesCookie(site, target.href, expected).catch(() => false))) {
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
