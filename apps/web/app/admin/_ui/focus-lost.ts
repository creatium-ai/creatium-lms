/** How a dialog of the shared components says that it is on its way out. */
const CLOSING = '[data-state="closing"] [aria-modal="true"]';

/**
 * Whether nothing on the page has focus once a dialog was closed. The page can be drawn again
 * before the dialog is off the screen. Focus is then still inside it, and is lost a moment later.
 * In a dialog that is open it is where somebody works now.
 */
export function isFocusLost(): boolean {
  const held = document.activeElement;
  return held === null || held === document.body || held.closest(CLOSING) !== null;
}
