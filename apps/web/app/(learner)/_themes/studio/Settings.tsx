import { DesktopLink } from '../../../_desktop/DesktopLink';
import type { JSX } from 'react';
import { SETTINGS_TITLE } from '../../_ui/routes';
import type { SettingsProps } from '../types';
import { RememberEmpty } from '../known-empty';
import {
  CalendarCard,
  Connectors,
  DownloadMyData,
  GoogleSignIn,
  LanguageCard,
  MyBadges,
  MyLms,
  MyPolicies,
  NoticeSwitches,
  PriorLearning,
} from './parts';
import ui from './ui.module.css';

/** What a person sets for themselves: their own accounts, their LMSs and their calendar. */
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
  return (
    <div className={ui.pane}>
      <div>
        <h1 className={ui.title}>{SETTINGS_TITLE}</h1>
        <p className={ui.lead}>Connect your work so practice matches your day</p>
      </div>
      <Connectors {...own} />
      {language ? <LanguageCard {...language} /> : null}
      <GoogleSignIn since={google} />
      {lms ? <MyLms items={lms} /> : null}
      <CalendarCard calendar={calendar} />
      {badges ? <MyBadges {...badges} /> : null}
      {notices ? <NoticeSwitches items={notices} /> : null}
      {policies ? <MyPolicies items={policies} /> : null}
      {priorLearning ? <PriorLearning items={priorLearning} /> : null}
      {desktopApp ? <DesktopLink /> : null}
      <DownloadMyData />
      <RememberEmpty screen="settings" isEmpty={!lms && !google && own.connectors.length === 0} />
    </div>
  );
}
