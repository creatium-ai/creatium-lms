import { ChevronLeftIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { ShellLink } from '../../admin/_ui/parts';
import inbox from '../learner/notifications/inbox.module.css';
import styles from './community.module.css';

interface PageProps {
  title: string;
  /** Where the way back leads, and what it is called. */
  back: { href: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}

/** The same page as the notifications have, for a list of posts and for one post. */
export const Page = ({ title, back, actions, children }: PageProps): JSX.Element => (
  <div className={`${inbox.inbox} ${styles.page}`}>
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
