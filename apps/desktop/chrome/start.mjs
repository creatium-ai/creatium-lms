import { homeUrl } from '../background/company.mjs';
import { pageOf, visiblePage } from './page.mjs';

const opening = new WeakMap();

export function reload(win) {
  const site = opening.get(win);
  if (site) {
    site.retry();
  } else {
    pageOf(win).reload();
  }
}

// The site and its partition already exist. A failed request only changes
// what the window shows. Retrying uses the very same guarded view.
export function firstLoad(site, load, refresh) {
  const win = site.window;
  async function attempt() {
    site.phase = 'loading';
    site.refreshBar();
    void refresh();
    const phase = await load(win, homeUrl(site.data));
    if (win.isDestroyed()) {
      return false;
    }
    const ok = phase === 'ready';
    if (ok) {
      opening.delete(win);
    }
    site.phase = phase;
    site.refreshBar();
    visiblePage(win, ok);
    if (ok && win.isFocused()) {
      pageOf(win).focus();
    }
    return ok;
  }
  site.retry = () => {
    if (site.phase === 'offline' || site.phase === 'error') {
      site.opening = attempt();
    }
  };
  opening.set(win, site);
  site.opening = attempt();
  return site.opening;
}
