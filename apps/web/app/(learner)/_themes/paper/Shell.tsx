'use client';

import { Bell, BarActions, NotificationStatus } from '../../learner/notifications/Bell';
import { usePathname } from 'next/navigation';
import type { CSSProperties, JSX } from 'react';
import { CoverLight } from '../../../_brand/CoverLight';
import { hasCompanyLook } from '../../../_brand/palette';
import { learnerStyle } from '../../../_brand/learner-colors';
import { LookOutside } from '../../../_brand/LookOutside';
import { ShellLink } from '../../../admin/_ui/parts';
import { SkipLink, useFocusMainOnNavigate } from '../../_ui/main-focus';
import { useKeptCourse } from '../../_courses/use-kept-course';
import { LEARNER_HOME, MAIN_ID } from '../../_ui/routes';
import { menuFor, openSection } from '../navigation';
import type { LearnerPerson, ShellProps } from '../types';
import { AccountMenu, AskCoach, CoachTalk } from './parts';
import { MakerColors } from './maker-colors';
import { BrandLogo } from '../_shared/BrandLogo';
import { SECTION_ICONS } from '../_shared/section-icons';
import styles from './shell.module.css';

function Navigation({ person }: { person: LearnerPerson }): JSX.Element {
  const open = openSection(usePathname());
  const withCourse = useKeptCourse();
  return (
    <nav className={styles.nav} aria-label="Main">
      {menuFor(person).map(({ section, label, href }) => (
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

export interface PaperShellProps extends ShellProps {
  /** The home shows the coach in the page, so the bar has no second way to it there. */
  homeHasCoach?: boolean;
  /** Sets the corners of the menu and the color of the initials, for a theme with its own. */
  frameClass?: string;
}

/** Without a course every home has the coach in its welcome: `onHome` then hides this one. */
function BarCoach({ homeHasCoach }: { homeHasCoach: boolean }): JSX.Element | null {
  const isHome = usePathname() === LEARNER_HOME;
  if (!isHome) {
    return <AskCoach />;
  }
  return homeHasCoach ? null : (
    <div className={styles.onHome}>
      <AskCoach />
    </div>
  );
}

function PaperHeader({
  person,
  brand,
  signOutPath,
  homeHasCoach,
  phone,
}: Pick<PaperShellProps, 'person' | 'brand' | 'signOutPath' | 'phone'> & {
  homeHasCoach: boolean;
}): JSX.Element {
  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Logo brand={brand} />
        {person === null ? null : <Navigation person={person} />}
      </div>
      <BarActions>
        <BarCoach homeHasCoach={homeHasCoach} />
        {usePathname() === LEARNER_HOME ? phone : null}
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

const Footer = ({ owner }: { owner: string }): JSX.Element => (
  <footer className={styles.footer}>
    © {new Date().getUTCFullYear()} {owner}
  </footer>
);

/** A bar at the top on wide screens. On a phone the menu moves to the bottom, near the thumb. */
export function Shell(props: PaperShellProps): JSX.Element {
  const { person, brand, look, background, signOutPath, coach = null, children } = props;
  const { homeHasCoach = true, frameClass = '', phone } = props;
  useFocusMainOnNavigate();
  return (
    <div
      className={`${styles.shell} ${frameClass}`.trim()}
      data-menu={person === null ? 'off' : 'on'}
      data-contained={frameClass === '' || undefined}
      data-company-look={hasCompanyLook(look) || undefined}
      data-picture={background === null ? undefined : 'own'}
      style={{ ...learnerStyle(look), ...pictureStyle(background) }}
    >
      <CoverLight look={look} />
      <LookOutside look={look} />
      <NotificationStatus signedIn={person !== null}>
        <CoachTalk coach={coach}>
          <SkipLink className={styles.skip} />
          <PaperHeader
            person={person}
            brand={brand}
            signOutPath={signOutPath}
            homeHasCoach={homeHasCoach}
            phone={phone}
          />
          <main id={MAIN_ID} tabIndex={-1} className={styles.main}>
            <MakerColors>{children}</MakerColors>
          </main>
          <Footer owner={brand.owner} />
        </CoachTalk>
      </NotificationStatus>
    </div>
  );
}
