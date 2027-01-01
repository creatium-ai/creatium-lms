'use client';

import { ChevronLeftIcon } from '@open-lms/maker-ui';
import { type JSX, type ReactNode, useContext } from 'react';
import { ShellLink } from '../../admin/_ui/parts';
import inbox from '../learner/notifications/inbox.module.css';
import { useLook } from '../_themes/_shared/look';
import { Shape } from '../_themes/_shared/pieces';
import atlas from '../_themes/atlas/screen.module.css';
import { FrameTheme } from '../_themes/same-theme';
import styles from './community.module.css';
import { inLook } from './in-look';

interface BackTo {
  href: string;
  label: string;
}

export interface PageProps {
  title: ReactNode;
  /** What the title is of. */
  note?: string;
  /** Where the way back leads. A page of the menu has none, and one that loads does not know yet. */
  back?: BackTo | 'loading';
  actions?: ReactNode;
  children: ReactNode;
}

const Back = ({ to }: { to: BackTo | 'loading' }): JSX.Element =>
  to === 'loading' ? (
    <Shape className={inbox.back} />
  ) : (
    <ShellLink className={inbox.back} href={to.href} aria-label={to.label}>
      <ChevronLeftIcon size={20} />
    </ShellLink>
  );

/** The title and what to do here, in the measures of the other pages of the menu. */
export const Page = inLook(({ title, note, back, actions, children }: PageProps): JSX.Element => {
  const { ui } = useLook();
  const own = useContext(FrameTheme) === 'atlas' ? `${atlas.screen} ${atlas.courses}` : '';
  return (
    <div className={`${ui.pane} ${own} ${styles.page}`}>
      {back === undefined ? null : <Back to={back} />}
      <div className={styles.head}>
        <div>
          <h1 className={ui.title}>{title}</h1>
          {note === undefined ? null : <p className={styles.soft}>{note}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
});
