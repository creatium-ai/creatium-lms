'use client';

import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AdminIcon } from '../../../admin/_ui/AdminIcon';
import { ShellLink } from '../../../admin/_ui/parts';
import { INBOX_PATH } from '../../_ui/routes';
import { readCount } from './client';
import bar from './bar.module.css';
import styles from './inbox.module.css';

interface Unread {
  count: number | null;
  opened: (all: boolean) => void;
  /** Counts again, after something was read on another page. */
  reload: () => void;
  /** People here can write to each other. */
  messages: boolean;
}

const UnreadContext = createContext<Unread>({
  count: null,
  opened: () => undefined,
  reload: () => undefined,
  messages: false,
});
export const useUnread = () => useContext(UnreadContext);

interface StatusProps {
  children: ReactNode;
  signedIn: boolean;
}
export function NotificationStatus({ children, signedIn }: StatusProps) {
  const path = usePathname();
  const [read, setRead] = useState<{ path: typeof path; count: number } | null>(null);
  const count = read?.path === path ? read.count : null;
  const [messages, setMessages] = useState(false);
  const [version, refresh] = useState(0);
  const reload = useCallback(() => refresh((previous) => previous + 1), []);
  useEffect(() => {
    if (!signedIn) {
      return;
    }
    let current = true;
    void readCount()
      .then((result) => {
        if (!current) {
          return;
        }
        setRead(result.ok ? { path, count: result.data.count } : null);
        setMessages((before) => (result.ok ? result.data.messages === true : before));
      })
      .catch(() => {
        if (current) {
          setRead(null);
        }
      });
    return () => {
      current = false;
    };
  }, [path, version, signedIn]);

  const opened = (all: boolean) => {
    setRead(count === null ? null : { path, count: all ? 0 : Math.max(0, count - 1) });
    reload();
  };
  return <UnreadContext value={{ count, opened, reload, messages }}>{children}</UnreadContext>;
}

export function Bell() {
  const { count } = useUnread();
  return (
    <ShellLink
      href={INBOX_PATH}
      aria-current={usePathname() === INBOX_PATH ? 'page' : undefined}
      className={styles.bell}
      aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
    >
      <AdminIcon name="bell" size={23} />
      {!!count && <span aria-hidden className={styles.dot} />}
    </ShellLink>
  );
}

export function BarActions({ children }: { children: ReactNode }) {
  return <div className={bar.actions}>{children}</div>;
}
