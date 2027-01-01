'use client';

import { ChevronLeftIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import inbox from '../notifications/inbox.module.css';

interface MessagePageProps {
  title: string;
  /** Where the way back leads, and what it is called. */
  back: { href: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}

/** The inbox's page, for everything about messages. */
export function MessagePage({ title, back, actions, children }: MessagePageProps): JSX.Element {
  return (
    <div className={inbox.inbox}>
      <div className={inbox.tools}>
        <ShellLink className={inbox.back} href={back.href} aria-label={back.label}>
          <ChevronLeftIcon size={20} />
        </ShellLink>
        {actions}
      </div>
      <h1>{title}</h1>
      {children}
    </div>
  );
}
