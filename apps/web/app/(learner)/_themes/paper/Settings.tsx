'use client';

import { DesktopLink } from '../../../_desktop/DesktopLink';
import type { JSX } from 'react';
import { SETTINGS_TITLE } from '../../_ui/routes';
import { RememberEmpty } from '../known-empty';
import type { SettingsProps } from '../types';
import {
  CalendarCard,
  Connectors,
  GoogleSignIn,
  LanguageCard,
  MyBadges,
  MyLms,
  MyPolicies,
  NoticeSwitches,
  PriorLearning,
} from './parts';
import { Profile } from './Profile';
import styles from './settings.module.css';
import ui from './ui.module.css';
import { useShowsApps } from './use-shows-apps';

function Apps(own: SettingsProps): JSX.Element {
  return (
    <section className={`${styles.card} ${styles.about}`} aria-label="Your apps">
      <h2>Your apps</h2>
      {own.connectors.length === 0 ? null : (
        <p className={styles.lead}>Connect the ones you use at work.</p>
      )}
      <Connectors {...own} />
    </section>
  );
}

/** The person's own account and calendar, then the accounts they connect, if there are any to connect. */
export function Settings({
  lms,
  google,
  calendar,
  desktopApp,
  badges,
  policies,
  priorLearning,
  notices,
  language,
  ...own
}: SettingsProps): JSX.Element {
  const showsApps = useShowsApps(own.connectors.length);
  return (
    <div className={ui.pane}>
      <h1 className={ui.title}>{SETTINGS_TITLE}</h1>
      <div className={styles.columns}>
        <div className={styles.own}>
          <Profile />
          {language ? <LanguageCard {...language} /> : null}
          <GoogleSignIn since={google} />
          {lms ? <MyLms items={lms} /> : null}
          <CalendarCard calendar={calendar} />
          {badges ? <MyBadges {...badges} /> : null}
          {notices ? <NoticeSwitches items={notices} /> : null}
          {policies ? <MyPolicies items={policies} /> : null}
          {priorLearning ? <PriorLearning items={priorLearning} /> : null}
          {desktopApp ? <DesktopLink /> : null}
        </div>
        {showsApps ? <Apps {...own} /> : null}
      </div>
      <RememberEmpty screen="settings" isEmpty={!showsApps} />
    </div>
  );
}
