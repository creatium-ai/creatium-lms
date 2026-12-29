import { app, BrowserWindow } from 'electron';
export function watchQuickWindows(chooser, current, prepare) {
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
  chooser?.once('ready-to-show', () => {
    if (!current()) {
      prepare();
    }
  });
  app.on('browser-window-created', (_event, win) => win.once('closed', closeIfAlone));
  chooser?.once('closed', closeIfAlone);
}
