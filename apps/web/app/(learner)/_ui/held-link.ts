'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Any answer will do: it means that the server can be reached. */
const HEALTH = '/health';
const TIMEOUT_MS = 8000;

/** Each of these opens the link somewhere else than in this tab, or saves it. */
const MODIFIERS = ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const;

const isInPage = ({ hash, pathname, search }: HTMLAnchorElement): boolean =>
  hash !== '' && pathname + search === window.location.pathname + window.location.search;

/** True for a link that puts another page of this site in place of this one. */
const replacesPage = (link: HTMLAnchorElement): boolean =>
  link.origin === window.location.origin &&
  (link.target === '' || link.target === '_self') &&
  !link.hasAttribute('download') &&
  !isInPage(link);

function pressedLink(event: MouseEvent): HTMLAnchorElement | null {
  const { target, button } = event;
  const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href]') : null;
  const isPlain = button === 0 && !MODIFIERS.some((key) => event[key]);
  return link !== null && isPlain && replacesPage(link) ? link : null;
}

async function canReachServer(): Promise<boolean> {
  try {
    await fetch(HEALTH, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    return true;
  } catch {
    return false;
  }
}

export interface HeldLink {
  isHeld: boolean;
  /** Opens the link if the server answers now. False when it does not. */
  tryAgain: () => Promise<boolean>;
  letGo: () => void;
}

/**
 * Holds back a press on a link while the browser has no network. The page to open is on the server,
 * so the browser would put its own error page in place of this one.
 */
export function useHeldLink(): HeldLink {
  const [link, setLink] = useState<HTMLAnchorElement | null>(null);
  // The browser may say there is no network while the server is on this very computer.
  const isPassing = useRef(false);
  useEffect(() => {
    const hold = (event: MouseEvent): void => {
      const pressed = navigator.onLine || isPassing.current ? null : pressedLink(event);
      if (pressed !== null) {
        event.preventDefault();
        setLink(pressed);
      }
    };
    // Before the link itself hears of it.
    document.addEventListener('click', hold, true);
    return () => document.removeEventListener('click', hold, true);
  }, []);
  const letGo = useCallback(() => setLink(null), []);
  const tryAgain = async (): Promise<boolean> => {
    if (!(await canReachServer())) {
      return false;
    }
    letGo();
    isPassing.current = true;
    link?.click();
    isPassing.current = false;
    return true;
  };
  return { isHeld: link !== null, tryAgain, letGo };
}
