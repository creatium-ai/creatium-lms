import { app, BrowserWindow } from 'electron';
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
