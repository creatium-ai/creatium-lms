'use client';

import {
  CalendarIcon,
  ChevronLeftIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
} from '@open-lms/maker-ui';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { device, type Device } from './device';
import type { Release } from './release';
import { changeVisibility } from './save';
import s from './desktop.module.css';

const platforms = ['windows', 'apple', 'intel'] as const;
const names = { windows: 'Windows', apple: 'Mac with Apple chip', intel: 'Mac with Intel chip' };

interface Props {
  files: Release;
  address: string;
  link: string;
  admin: boolean;
  visible: boolean;
  children: ReactNode;
}

function Copy({ text, label }: { text: string; label: string }) {
  const [message, set] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      set('Copied');
    } catch {
      set('Select and copy');
    }
  }
  return (
    <div className={s.copy}>
      <button type="button" onClick={copy}>
        <CopyIcon size={18} />
        <span aria-live="polite">{message || label}</span>
      </button>
      {message === 'Select and copy' ? (
        <input
          aria-label={label}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
          value={text}
        />
      ) : null}
    </div>
  );
}

function Details({ files }: { files: Release }) {
  return (
    <details>
      <summary>Details</summary>
      <dl>
        {platforms.map((id) => (
          <div key={id}>
            <dt>
              {names[id]} · {(files[id].bytes / 1e6).toFixed(1)} MB · SHA-256
            </dt>
            <dd>
              <code>{files[id].sha256}</code>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function Files({ files, platform }: { files: Release; platform: Exclude<Device, 'phone'> }) {
  const main = platform === 'other' ? null : platform;
  const others = platforms.filter((id) => id !== main);
  return (
    <>
      {main ? (
        <a className={s.primary} href={files.base + files[main].name} referrerPolicy="no-referrer">
          <DownloadIcon size={20} />
          Download for {main === 'windows' ? 'Windows' : 'Mac'}
        </a>
      ) : (
        <strong>Available for Windows and Mac</strong>
      )}
      <div className={s.meta}>
        Version {files.version}
        {main ? ' · ' + Math.round(files[main].bytes / 1e6) + ' MB' : ''}
        {main && main !== 'windows' ? ' · ' + names[main].slice(9) : ''}
        <Details files={files} />
      </div>
      <div className={s.others}>
        Also for{' '}
        {others.map((id) => (
          <a key={id} href={files.base + files[id].name} referrerPolicy="no-referrer">
            {names[id]}
          </a>
        ))}
      </div>
    </>
  );
}

function Admin({ initial, link, phone }: { initial: boolean; link: string; phone: boolean }) {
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
    <footer className={s.admin}>
      <button role="switch" type="button" aria-checked={on} disabled={busy} onClick={change}>
        <span className={s.toggle} />
        Show to learners
      </button>
      {failed ? <span role="alert">Couldn’t save. Try again.</span> : null}
      {phone ? null : <Copy text={link} label="Copy link" />}
    </footer>
  );
}

function WindowBar({ platform, name }: { name: string; platform: Device | undefined }) {
  const mac = platform === 'apple' || platform === 'intel';
  return (
    <div className={s.bar}>
      {mac ? <span className={s.lights} aria-hidden="true" /> : null}
      {name}
      <span aria-hidden="true">{mac ? '' : '−  □  ×'}</span>
    </div>
  );
}

function Features() {
  return (
    <div className={s.features}>
      <span>
        <svg
          width="19"
          height="19"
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
        <ClockIcon size={19} />
        Today and next
      </span>
      <span>
        <CalendarIcon size={19} />
        Calendar dates
      </span>
    </div>
  );
}

function Actions({
  files,
  link,
  platform,
}: Pick<Props, 'files' | 'link'> & { platform: Device | undefined }) {
  const phone = platform === 'phone';
  return (
    <div className={s.actions}>
      <div>
        <h2>{files.name ?? 'Your LMS'} for your computer</h2>
        <p>Your courses, reminders and due dates in one app.</p>
      </div>
      {!platform ? <span role="status">Loading…</span> : null}
      {phone ? (
        <div className={s.phone}>
          <strong>Open this page on your computer</strong>
          <Copy text={link} label="Copy link" />
        </div>
      ) : null}
      {platform && platform !== 'phone' ? <Files files={files} platform={platform} /> : null}
    </div>
  );
}

function Controls({
  admin,
  address,
  link,
  visible,
  phone,
}: Pick<Props, 'admin' | 'address' | 'link' | 'visible'> & { phone: boolean }) {
  if (!admin && phone) {
    return null;
  }
  return (
    <div className={s.controls}>
      {!phone ? (
        <div className={s.address}>
          <div>
            Your LMS address<small>{address}</small>
          </div>
          <Copy text={address} label="Copy" />
        </div>
      ) : null}
      {admin ? <Admin initial={visible} link={link} phone={phone} /> : null}
    </div>
  );
}

export function Download({ files, address, admin, children, visible, link }: Props) {
  const [platform, set] = useState<Device>();
  useEffect(() => {
    void device().then(set);
  }, []);
  const phone = platform === 'phone';
  return (
    <section className={s.page}>
      <Link href={admin ? '/admin/settings' : '/settings'} className={s.back}>
        <ChevronLeftIcon size={18} />
        Settings
      </Link>
      <h1>Desktop app</h1>

      <div className={s.grid}>
        <div className={s.picture}>
          <div className={s.frame}>
            <WindowBar platform={platform} name={files.name ?? 'Your LMS'} />
            {children}
          </div>
        </div>
        <Actions files={files} link={link} platform={platform} />
      </div>
      <Features />
      {platform ? (
        <Controls admin={admin} visible={visible} address={address} link={link} phone={phone} />
      ) : null}
    </section>
  );
}
