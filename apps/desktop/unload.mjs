import { pageOf } from './chrome/page.mjs';
import { setTimeout } from 'node:timers';

// Quit asks every window at once. Their answers arrive within this time of the first one.
const SAME_QUIT_MS = 500;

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

/** One question at a time. A page asked about meanwhile, or without an answer, stays. */
function oneQuestion(dialog) {
  let open = false;
  function ask(win) {
    if (open) {
      return false;
    }
    open = true;
    try {
      return askToLeave(dialog, win);
    } catch {
      return false;
    } finally {
      open = false;
    }
  }
  return { ask, isOpen: () => open };
}

// Electron asks about a blocked unload synchronously, including during app.quit().
// Keep the page's veto unless the user explicitly overrides it.
export function guardUnloads(app, dialog) {
  let quitting = false;
  const question = oneQuestion(dialog);
  let stayed = false;
  app.on('before-quit', (event) => {
    if (question.isOpen()) {
      event.preventDefault();
      return;
    }
    quitting = true;
    stayed = false;
  });
  // One Stay answers for every window of that quit.
  function cancelQuit() {
    quitting = false;
    stayed = true;
    setTimeout(() => {
      stayed = false;
    }, SAME_QUIT_MS).unref();
  }

  function watch(win) {
    pageOf(win).on('did-create-window', watch);
    pageOf(win).on('will-prevent-unload', (event) => {
      if (stayed) {
        return;
      }
      const duringQuit = quitting;
      if (question.ask(win) && (!duringQuit || quitting)) {
        // preventDefault overrides beforeunload. Without it Electron also cancels Quit.
        event.preventDefault();
      } else if (duringQuit) {
        cancelQuit();
      }
    });
  }
  return { watch, isQuitting: () => quitting };
}
