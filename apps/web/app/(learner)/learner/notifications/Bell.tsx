'use client';

import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AdminIcon } from '../../../admin/_ui/AdminIcon';
import { ShellLink } from '../../../admin/_ui/parts';
import { INBOX_PATH } from '../../_ui/routes';
import { readCount } from './client';
import bar from './bar.module.css';
import styles from './inbox.module.css';

interface Unread {
  count: number | null;
  opened: (all: boolean) => void;
}

const UnreadContext = createContext<Unread>({ count: null, opened: () => undefined });
export const useUnread = () => useContext(UnreadContext);

export function NotificationStatus({
  children,
  signedIn,
}: {
  children: ReactNode;
  signedIn: boolean;
}) {
  const path = usePathname();
  const [read, setRead] = useState<{ path: typeof path; count: number } | null>(null);
  const count = read?.path === path ? read.count : null;
  const [version, refresh] = useState(0);
  useEffect(() => {
    if (!signedIn) {
      return;
    }
    let current = true;
    void readCount()
      .then((result) => {
        if (current) {
          setRead(result.ok ? { path, count: result.data.count } : null);
        }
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
    refresh((previous) => previous + 1);
  };
  return <UnreadContext value={{ count, opened }}>{children}</UnreadContext>;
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
