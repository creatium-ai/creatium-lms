/**
 * Whether nothing on the page has focus once a dialog was closed. The page can be drawn again
 * before the dialog is off the screen. Focus is then still inside it, and is lost a moment later.
 */
export function isFocusLost(): boolean {
  const held = document.activeElement;
  return held === null || held === document.body || held.closest('[aria-modal="true"]') !== null;
}
