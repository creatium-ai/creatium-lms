import { createContext, useContext, useEffect, useRef, useState, type JSX } from 'react';
import type { Connections } from '../../_connections/use-connections';
import { LookAgain } from './LookAgain';
import { useLook } from './look';
import { SetPanelOpen } from './reveal-panel';

/** Optional slot for a count outside the list, including changes since the page opened. */
export const ConnectedCount = createContext<((count: number) => void) | null>(null);

interface ConnectorNewsProps {
  connections: Connections;
  /** Said until something is pressed. */
  justConnected?: string;
}

/** What the address says of the last sign-in, once: a reload or a bookmark does not repeat it. */
function useSaidOnce(name: string | undefined): string | null {
  // Kept: the page reads itself again, and its address then says nothing of it.
  const [said] = useState(name);
  useEffect(() => {
    if (said !== undefined) {
      // Null, not the state Next keeps there: only then does the router take the new address too.
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [said]);
  return said === undefined ? null : `${said} is connected.`;
}

/** What the last press came to. Both stay on the page, so a screen reader hears the first one. */
export function ConnectorNews({ connections, justConnected }: ConnectorNewsProps): JSX.Element {
  const { settings: styles } = useLook();
  const { failure, done, busy, unsure, lookAgain } = connections;
  const news = useSaidOnce(justConnected);
  const box = useRef<HTMLDivElement>(null);
  const report = useContext(ConnectedCount);
  const setOpen = useContext(SetPanelOpen);
  useEffect(() => {
    if (failure) {
      setOpen?.(true);
    }
  }, [failure, setOpen]);
  useEffect(() => {
    report?.(connections.items.filter(({ connected }) => connected).length);
  }, [connections.items, report]);
  const again = async (): Promise<void> => {
    if (await lookAgain()) {
      // The button is gone then, and the focus was on it.
      box.current?.focus();
    }
  };
  return (
    <div ref={box} tabIndex={-1}>
      <p role="status" className={styles.note}>
        {done ?? (failure === null && busy === null ? news : null)}
      </p>
      <p role="alert" className={styles.note}>
        {failure}
      </p>
      {unsure.length > 0 ? <LookAgain busy={busy !== null} onLook={() => void again()} /> : null}
    </div>
  );
}
