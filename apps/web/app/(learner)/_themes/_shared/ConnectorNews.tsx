import { createContext, useContext, useEffect, useRef, type JSX } from 'react';
import type { Connections } from '../../_connections/use-connections';
import { LookAgain } from './LookAgain';
import { useLook } from './look';
import { SetPanelOpen } from './reveal-panel';

/** Optional slot for a count outside the list, including changes since the page opened. */
export const ConnectedCount = createContext<((count: number) => void) | null>(null);

interface ConnectorNewsProps {
  connections: Connections;
  /** Said until something is pressed. */
  news: string | null;
}

/** What the last press came to. Both stay on the page, so a screen reader hears the first one. */
export function ConnectorNews({ connections, news }: ConnectorNewsProps): JSX.Element {
  const { settings: styles } = useLook();
  const { failure, done, busy, unsure, lookAgain } = connections;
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
