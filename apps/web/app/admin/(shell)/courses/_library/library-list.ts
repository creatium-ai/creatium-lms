import { LIBRARY_LIST_ID } from './library-state';

/** The list of the library, which takes the focus when the card that had it leaves. */
export const libraryList = (): HTMLElement | null => document.getElementById(LIBRARY_LIST_ID);
