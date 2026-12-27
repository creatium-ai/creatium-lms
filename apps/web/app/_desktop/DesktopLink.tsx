'use client';

import { DownloadIcon } from '@open-lms/maker-ui';
import Link from 'next/link';
import s from './desktop.module.css';

export function DesktopLink() {
  return (
    <Link className={s.row} href="/settings/desktop" prefetch={false}>
      <DownloadIcon size={20} />
      Desktop app
    </Link>
  );
}
