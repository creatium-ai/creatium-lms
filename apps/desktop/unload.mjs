function askToLeave(dialog, win) {
  const answer = dialog.showMessageBoxSync(win, {
    type: 'question',
    message: 'Leave this page?',
    detail: 'Changes you made may not be saved.',
    buttons: ['Stay', 'Leave'],
    defaultId: 0,
    cancelId: 0,
  });
  return answer === 1;
}

// Electron asks about a blocked unload synchronously, including during app.quit().
// Keep the page's veto unless the user explicitly overrides it.
export function guardUnloads(app, dialog) {
  let quitting = false;
  let asking = false;

  app.on('before-quit', (event) => {
    if (asking) {
      event.preventDefault();
      return;
    }
    quitting = true;
  });

  function leave(win) {
    if (asking) {
      return false;
    }
    asking = true;
    try {
      return askToLeave(dialog, win);
    } catch {
      return false;
    } finally {
      asking = false;
    }
  }

  function watch(win) {
    win.webContents.on('did-create-window', watch);
    win.webContents.on('will-prevent-unload', (event) => {
      const duringQuit = quitting;
      if (leave(win) && (!duringQuit || quitting)) {
        // preventDefault overrides beforeunload. Without it Electron also cancels Quit.
        event.preventDefault();
      } else {
        quitting = false;
      }
    });
  }

  return { watch, isQuitting: () => quitting };
}
