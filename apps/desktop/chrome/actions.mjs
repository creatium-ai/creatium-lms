import { URL } from 'node:url';
import { activeRows } from '../background/planner.mjs';
import { pageOf } from './page.mjs';
import { pageName } from '../site-name.mjs';

export function due(data, now) {
  const tomorrow = (Math.floor(now / 86400000) + 1) * 86400000;
  return Boolean(
    data.id &&
    !data.paused &&
    !data.signedOut &&
    activeRows(data, now).some((row) => Date.parse(row.dueAt) < tomorrow),
  );
}

function visibleDeadline(data, name, inside, loading) {
  const sameName = !name || !data.name || name === data.name;
  return inside && !loading && sameName && due(data, Date.now());
}

export function state(page, site) {
  const current = URL.parse(page.getURL());
  const inside = current?.origin === new URL(site.data.address).origin;
  const history = page.navigationHistory;
  const name = inside && pageName(page, site.data);
  const loading = page.isLoadingMainFrame();
  return {
    name: name && name === site.data.name ? site.label() : name || current?.host,
    back: history.canGoBack(),
    forward: !loading && history.canGoForward(),
    reload: Boolean(current) && !loading,
    due: visibleDeadline(site.data, name, inside, loading),
  };
}

export function navigate(page, action, enabled) {
  if (!enabled[action]) {
    return;
  }
  if (action === 'back') {
    page.navigationHistory.goBack();
  }
  if (action === 'forward') {
    page.navigationHistory.goForward();
  }
  if (action === 'reload') {
    page.reload();
  }
}

export function shortcuts(win, find, mac) {
  const page = pageOf(win);
  const bar = win.webContents;
  const modifier = (input) => (mac ? input.meta : input.control);
  function key(event, input) {
    if (input.type !== 'keyDown' || input.isComposing || input.alt || input.shift) {
      return;
    }
    if (input.key === 'F6') {
      event.preventDefault();
      if (bar.isFocused()) {
        page.focus();
      } else {
        bar.focus();
        bar.send('focus-site');
      }
    } else if (modifier(input) && input.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (!input.isAutoRepeat) {
        find();
      }
    }
  }
  page.on('before-input-event', key);
  bar.on('before-input-event', key);
}

export function viewActions() {
  const item = (label, accelerator, run) => ({
    label,
    accelerator,
    click: (_item, win) => {
      if (win) {
        run(pageOf(win));
      }
    },
  });
  const zoom = (by) => (page) => {
    page.zoomLevel = Math.max(-3, Math.min(5, page.zoomLevel + by));
  };
  return [
    item('Reload', 'CmdOrCtrl+R', (page) => page.reload()),
    item('Actual Size', 'CmdOrCtrl+0', (page) => {
      page.zoomLevel = 0;
    }),
    item('Zoom In', 'CmdOrCtrl+Plus', zoom(1)),
    item('Zoom Out', 'CmdOrCtrl+-', zoom(-1)),
  ];
}
