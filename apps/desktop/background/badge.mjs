import process from 'node:process';
import { app, BrowserWindow, nativeImage } from 'electron';
import { countOverdue, overlay } from './overdue.mjs';

export function watchBadge(sites) {
  let count;
  let image;
  function draw(win) {
    if (process.platform === 'win32' && !win.isDestroyed()) {
      win.setOverlayIcon(image ?? null, count ? count + ' overdue courses' : '');
    }
  }
  app.on('browser-window-created', (_event, win) => win.on('show', () => draw(win)));
  return () => {
    const next = countOverdue(sites, Date.now());
    if (count === next) {
      return;
    }
    count = next;
    if (process.platform === 'darwin') {
      app.dock.setBadge(count ? String(count) : '');
    }
    if (process.platform === 'win32') {
      image = count
        ? nativeImage.createFromBitmap(overlay(count), { width: 64, height: 64 })
        : null;
      BrowserWindow.getAllWindows().forEach(draw);
    }
  };
}
