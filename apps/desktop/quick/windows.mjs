import { app, BrowserWindow } from 'electron';
import { pageOf } from '../chrome/page.mjs';
import { companyCookie } from '../background/company.mjs';
import { consistentName, pageName } from '../site-name.mjs';
import { search as lookup } from './search.mjs';

export async function search(site, words, selection) {
  const result = await lookup(site, words, selection);
  if (!result?.id) {
    return result;
  }
  const { win, saved, origin } = site;
  const page = pageOf(win);
  const url = origin + '/learner-api/me/courses';
  const cookie = await companyCookie(page.session, url).catch(() => null);
  if (page.isDestroyed() || (cookie !== undefined && cookie !== result.id)) {
    return null;
  }
  return consistentName(saved.data, result.id, pageName(page, saved.data)) ? result : null;
}

export function watchQuickWindows(current) {
  function closeIfAlone() {
    const panel = current();
    if (
      panel &&
      !panel.isDestroyed() &&
      BrowserWindow.getAllWindows().every((win) => win === panel)
    ) {
      panel.destroy();
    }
  }
  app.on('browser-window-created', (_event, win) => win.once('closed', closeIfAlone));
}
