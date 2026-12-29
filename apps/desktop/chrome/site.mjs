import path from 'node:path';
import process from 'node:process';
import { app, screen, WebContentsView } from 'electron';
import { createWindow, isQuitting, securePage } from '../windows.mjs';
import { mount } from './page.mjs';
import { lockPage, titleBar } from './frame.mjs';

const bar = path.join(import.meta.dirname, 'bar.cjs');

export function siteWindow(site, size) {
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const win = createWindow(app.name, bar, {
    width: Math.min(workArea.width, size?.width ?? 1440),
    height: Math.min(workArea.height, size?.height ?? 808),
    minWidth: 360,
    minHeight: 260,

    ...titleBar(48),
  });
  lockPage(win.webContents);
  const view = new WebContentsView({
    webPreferences: {
      partition: site.partition,
      nodeIntegration: false,
      sandbox: true,
      contextIsolation: true,
      webviewTag: false,
      backgroundThrottling: !process.argv.includes('--hidden'),
    },
  });
  view.setVisible(false);
  mount(win, view, isQuitting, () => app.quit());
  securePage(win, site);
  win.on('show', () => {
    if (win.isFocusable() && view.webContents.getURL()) {
      view.webContents.focus();
    }
  });
  return win;
}
