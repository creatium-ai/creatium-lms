'use client';

import { Bell, BarActions, NotificationStatus } from '../../learner/notifications/Bell';
import { usePathname } from 'next/navigation';
import type { CSSProperties, JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { useNotedPresses } from '../../_course/opened-by-press';
import { SkipLink, useFocusMainOnNavigate } from '../../_ui/main-focus';
import { useKeptCourse } from '../../_courses/use-kept-course';
import { LEARNER_HOME, MAIN_ID } from '../../_ui/routes';
import type { ShellProps } from '../types';
import { AccountMenu, AskCoach, CoachTalk } from './parts';
import { MakerColors } from './maker-colors';
import { menuFor } from '../navigation';
import { openInRoom, ROOM_MENU } from './navigation';
import { BrandLogo } from '../_shared/BrandLogo';
import { SECTION_ICONS } from '../_shared/section-icons';
import { roomStyle } from './room-style';
import styles from './shell.module.css';

function Navigation({ hasCatalog }: { hasCatalog?: boolean }): JSX.Element {
  const open = openInRoom(usePathname());
  const withCourse = useKeptCourse();
  return (
    <nav className={styles.nav} aria-label="Main">
      {menuFor(ROOM_MENU, hasCatalog).map(({ section, label, href }) => (
        <ShellLink
          key={section}
          href={withCourse(href)}
          aria-current={open?.section === section ? open.current : undefined}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d={SECTION_ICONS[section]} />
          </svg>
          {label}
        </ShellLink>
      ))}
    </nav>
  );
}

function Logo({ brand }: Pick<ShellProps, 'brand'>): JSX.Element {
  return (
    <ShellLink className={styles.logo} href={useKeptCourse()(LEARNER_HOME)}>
      <BrandLogo brand={brand} />
    </ShellLink>
  );
}

const pictureStyle = (address: string | null): CSSProperties =>
  address === null ? {} : ({ '--picture': `url(${JSON.stringify(address)})` } as CSSProperties);

const Footer = ({ owner }: { owner: string }): JSX.Element => (
  <footer className={styles.footer}>
    © {new Date().getFullYear()} {owner}
  </footer>
);

/** A bar at the top on wide screens. On a phone the menu moves to the bottom, near the thumb. */
export function Shell({
  person,
  brand,
  look,
  background,
  signOutPath,
  coach = null,
  phone,
  children,
}: ShellProps): JSX.Element {
  useFocusMainOnNavigate();
  useNotedPresses();
  return (
    <div
      className={styles.shell}
      data-learner-theme="studio"
      data-menu={person === null ? 'off' : 'on'}
      data-picture={background === null ? undefined : 'own'}
      style={{ ...roomStyle(look), ...pictureStyle(background) }}
    >
      <NotificationStatus signedIn={person !== null}>
        <CoachTalk coach={coach}>
          <SkipLink className={styles.skip} />
          <StudioHeader person={person} brand={brand} signOutPath={signOutPath} phone={phone} />
          <main id={MAIN_ID} tabIndex={-1} className={styles.main}>
            <MakerColors>{children}</MakerColors>
          </main>
          <Footer owner={brand.owner} />
        </CoachTalk>
      </NotificationStatus>
    </div>
  );
}

function StudioHeader({
  person,
  brand,
  signOutPath,
  phone,
}: Pick<ShellProps, 'person' | 'brand' | 'signOutPath' | 'phone'>) {
  const isHome = usePathname() === LEARNER_HOME;
  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Logo brand={brand} />
        {person === null ? null : <Navigation hasCatalog={person.hasCatalog} />}
      </div>
      <BarActions>
        {isHome ? phone : <AskCoach />}
        {person && (
          <>
            <Bell />
            <AccountMenu person={person} signOutPath={signOutPath} />
          </>
        )}
      </BarActions>
    </header>
  );
}
