import { fireEvent } from '@testing-library/react';

/** The editor asks where its words are on the screen, and a test has no layout. */
export function noLayout(): void {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  // jsdom has no event for the clipboard, and the editor makes one to paste by itself.
  globalThis.ClipboardEvent ??= class extends Event {
    clipboardData = null;
  } as typeof ClipboardEvent;
}

/** Plain text on the clipboard, as a browser hands it over. */
export function pasteText(box: HTMLElement, text: string): void {
  const getData = (type: string): string => (type === 'text/plain' ? text : '');
  fireEvent.paste(box, { clipboardData: { files: [], getData } });
}
