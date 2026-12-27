'use client';

import { CalendarIcon, ChevronLeftIcon, SearchIcon, Switch } from '@open-lms/maker-ui';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { device, type Device } from './device';
import { Files } from './Files';
import type { Release } from './release';
import type { TestApp } from './staging';
import { changeVisibility } from './save';
import { Copy, Phone } from './Phone';
import s from './desktop.module.css';

interface Props {
  files: Release | TestApp;
  initial?: Device;
  address: string;
  link: string;
  admin: boolean;
  visible: boolean;
  canEmail?: boolean;
  children: ReactNode;
}

function Admin({ initial }: { initial: boolean }) {
  const [on, set] = useState(initial);
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  async function change() {
    wait(true);
    const ok = await changeVisibility(!on).catch(() => false);
    if (ok) {
      set(!on);
    }
    fail(!ok);
    wait(false);
  }
  return (
    <div className={s.admin}>
      <div>
        <span>Show to learners</span>
        <small id="desktop-help">They’ll find it in Settings under their name.</small>
        {failed ? <small role="alert">Couldn’t save. Try again.</small> : null}
      </div>
      <Switch
        aria-label="Show to learners"
        aria-describedby="desktop-help"
        checked={on}
        disabled={busy}
        onChange={change}
      />
    </div>
  );
}

function Features() {
  return (
    <div className={s.features}>
      <span>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <path d="M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20q2 3 4 0M12 4V2" />
        </svg>
        Reminders on time
      </span>
      <span>
        <CalendarIcon size={20} />
        Due dates in your calendar
      </span>
      <span>
        <SearchIcon size={20} />
        Find a lesson from anywhere
      </span>
    </div>
  );
}

function Header({ admin }: { admin: boolean }) {
  return (
    <>
      <Link href={admin ? '/admin/settings' : '/settings'} className={s.back}>
        <ChevronLeftIcon size={18} />
        Settings
      </Link>
      <h1>Desktop app</h1>
    </>
  );
}

export function NotConfigured() {
  return (
    <section className={s.page}>
      <Header admin />
      <div className={s.empty}>No desktop download is available right now.</div>
    </section>
  );
}

function Actions({
  files,
  link,
  platform,
  admin,
  canEmail,
}: Pick<Props, 'files' | 'link' | 'admin' | 'canEmail'> & { platform: Device }) {
  const test = 'test' in files;
  return (
    <div className={s.actions}>
      <div>
        {test ? <strong className={s.badge}>Test version</strong> : null}
        <h2>{files.name ?? 'Your LMS'} for your computer</h2>
        <p>Your courses, reminders and due dates in one app.</p>
      </div>
      {platform === 'phone' ? (
        <Phone link={link} admin={admin} email={!test && !!canEmail} />
      ) : (
        <Files files={files} platform={platform} />
      )}
    </div>
  );
}

export function Download(props: Props) {
  const { files, address, admin, children, visible } = props;
  const [platform, set] = useState<Device>(props.initial ?? 'other');
  useEffect(() => {
    void device().then(set);
  }, []);
  const phone = platform === 'phone';
  const test = 'test' in files;
  if (test && !admin) {
    return null;
  }
  return (
    <section className={s.page}>
      <Header admin={admin} />
      <div className={s.grid}>
        <div className={s.picture}>
          <div className={s.frame}>{children}</div>
        </div>
        <Actions {...props} platform={platform} />
      </div>
      <Features />
      <div className={s.controls}>
        {!phone ? (
          <div className={s.address}>
            <div>
              Your LMS address<small>{address.replace(/^https?:\/\//, '')}</small>
            </div>
            <Copy text={address} label="Copy" />
          </div>
        ) : null}
        {admin && !test ? <Admin initial={visible} /> : null}
      </div>
    </section>
  );
}
