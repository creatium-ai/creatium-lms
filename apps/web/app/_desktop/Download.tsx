'use client';

import Image from 'next/image';
import { BookIcon, CalendarIcon, ChevronLeftIcon, SearchIcon } from '@open-lms/maker-ui';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { forLms } from '../_lms/page-param';
import { device, type Device } from './device';
import { Files } from './Files';
import type { Release } from './release';
import type { TestApp } from './staging';
import { Visibility } from './Visibility';
import { Copy, Phone } from './Phone';
import s from './desktop.module.css';

interface Props {
  files: Omit<Release, 'base'> | TestApp;
  company: { id: string; name: string | null; icon: string | null };
  initial?: Device;
  address: string | null;
  link: string | null;
  admin: boolean;
  visible: boolean;
  canEmail?: boolean;
  /** Opens the LMS on a phone. Not shown on a phone itself. */
  code?: ReactNode;
  children: ReactNode;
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

export function NotConfigured({ children }: { children?: ReactNode }) {
  // An iPad says it is a Mac, and only the page can tell.
  const [isPhone, setPhone] = useState(false);
  useEffect(() => {
    void device().then((found) => setPhone(found === 'phone'));
  }, []);
  return (
    <section className={s.page}>
      <Header admin />
      <div className={s.empty}>No desktop download is available right now.</div>
      {isPhone ? null : children}
    </section>
  );
}

function CompanyIcon({ icon }: { icon: string | null }) {
  const [broken, setBroken] = useState(false);
  return icon && !broken ? (
    <Image src={icon} width={32} height={32} alt="" unoptimized onError={() => setBroken(true)} />
  ) : (
    <BookIcon size={32} />
  );
}

type ActionProps = Props & { platform: Device };

function Choices({ platform, files, company, address, link, admin, canEmail }: ActionProps) {
  if (platform === 'app') {
    return (
      <div className={s.phone}>
        <strong>You&apos;re using the app</strong>
        {link ? <Copy text={link} label="Copy link" primary /> : null}
      </div>
    );
  }
  if (platform === 'phone') {
    return link ? (
      <Phone link={link} admin={admin} email={!('test' in files) && !!canEmail} />
    ) : (
      <p>Open this page on your computer.</p>
    );
  }
  return (
    <>
      <Files files={files} platform={platform} company={company.id} admin={admin} />
      {address ? (
        <a className={s.openApp} href={'yourlms://setup?site=' + encodeURIComponent(address)}>
          Open the app
        </a>
      ) : null}
    </>
  );
}

function Actions(props: ActionProps) {
  const { files, company } = props;
  const icon = company.icon && forLms(company.icon, company.id);
  const test = 'test' in files;
  return (
    <div className={s.actions}>
      <div>
        {test ? <strong className={s.badge}>Test version</strong> : null}
        <h2>
          <CompanyIcon key={icon} icon={icon} />
          {company.name ?? files.name ?? 'Your LMS'} for desktop
        </h2>
        <p>Your courses, reminders and due dates in one app.</p>
      </div>
      <Choices {...props} />
    </div>
  );
}

export function Download(props: Props) {
  const { files, address, admin, children, visible } = props;
  const [platform, set] = useState<Device>(props.initial ?? 'other');
  useEffect(() => {
    if (props.initial !== 'app') {
      void device().then(set);
    }
  }, [props.initial]);
  const showAddress = platform !== 'phone' && platform !== 'app';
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
      {platform !== 'phone' && props.code}
      <Features />
      <div className={s.controls}>
        {showAddress && address ? (
          <div className={s.address}>
            <div>
              Your LMS address<small>{address.replace(/^https?:\/\//, '')}</small>
            </div>
            <Copy text={address} label="Copy" />
          </div>
        ) : null}
        {admin && !test ? <Visibility key={props.company.id} initial={visible} /> : null}
      </div>
    </section>
  );
}
