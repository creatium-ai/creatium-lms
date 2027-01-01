'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { Dialog, SearchIcon, useShellLayout } from '@open-lms/maker-ui';
import { usePathname } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { useIsClient } from '../../_ui/useIsClient';
import { isFullScreen, type ShellGroup } from '../_ui/shell-model';
import { SEARCH_COPY as C } from './copy';
import { SearchBox } from './SearchBox';
import { LOW_WINDOW, Tile } from './styles';

const OpenSearch = createContext<() => void>(() => undefined);

const isMac = (): boolean => navigator.platform.startsWith('Mac');

/** On a Mac, Ctrl+K takes away the rest of a line, so only Cmd+K is the one for the search. */
const isSearchKey = (event: KeyboardEvent): boolean =>
  event.key.toLowerCase() === 'k' &&
  !event.shiftKey &&
  !event.altKey &&
  (isMac() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);

/** Where a page is written the keys make a link, and a dialog that is open is finished first. */
const isTaken = ({ defaultPrevented, target }: KeyboardEvent): boolean =>
  defaultPrevented ||
  (target instanceof HTMLElement && target.isContentEditable) ||
  document.querySelector('[aria-modal="true"]') !== null;

function useSearchKey(isOff: boolean, open: () => void): void {
  useEffect(() => {
    if (isOff) {
      return undefined;
    }
    const press = (event: KeyboardEvent): void => {
      if (isSearchKey(event) && !isTaken(event)) {
        event.preventDefault();
        open();
      }
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, [isOff, open]);
}

export interface AdminSearchProps {
  menu: readonly ShellGroup[];
  children: ReactNode;
}

/** The one search of the admin area, over every page of it. Ctrl+K and the menu open it. */
export function AdminSearch({ menu, children }: AdminSearchProps): JSX.Element {
  const pathname = usePathname();
  // The page it was opened on: on another one it is closed, whatever led there.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = useCallback(() => setOpenOn(pathname), [pathname]);
  const close = (): void => setOpenOn(null);
  useSearchKey(isFullScreen(pathname), open);
  return (
    <OpenSearch.Provider value={open}>
      {children}
      <Dialog open={openOn === pathname} onClose={close} title={C.title} size="form">
        <SearchBox menu={menu} onOpen={close} />
      </Dialog>
    </OpenSearch.Provider>
  );
}

const useKeys = (): string => (useIsClient() && isMac() ? 'Cmd K' : 'Ctrl K');

/** What a line for the search needs while a low window has no room for its tile, or null. */
export function useSearchLine(): { open: () => void; keys: string } | null {
  const open = useContext(OpenSearch);
  const keys = useKeys();
  const isLow = useMediaQuery(LOW_WINDOW);
  const isPhone = useShellLayout() === 'phone';
  return isLow && !isPhone ? { open, keys } : null;
}

/** The way to the search: under the logo in the menu, or beside the picture on a phone. */
export function SearchTile({ place }: { place: 'rail' | 'phone' }): JSX.Element | null {
  const open = useContext(OpenSearch);
  const isPhone = useShellLayout() === 'phone';
  const keys = useKeys();
  if (isPhone !== (place === 'phone')) {
    return null;
  }
  return (
    <Tile
      type="button"
      data-place={place}
      aria-label={C.open}
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      title={isPhone ? undefined : `${C.title} (${keys})`}
      onClick={open}
    >
      <SearchIcon />
    </Tile>
  );
}
