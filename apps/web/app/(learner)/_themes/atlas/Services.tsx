import type { JSX } from 'react';
import { MINE as MY_BADGES } from '../../../_badges/copy';
import { DesktopLink } from '../../../_desktop/DesktopLink';
import { useTexts } from '../../../_language/LanguageProvider';
import { LANGUAGE_WORDS } from '../../../_language/words';
import { MY_LMS_TITLE } from '../../../_lms/paths';
import { MINE } from '../../../_policies/copy';
import { PRIOR } from '../../../_prior-learning/copy';
import { COPY as MEMORY } from '../_shared/coach-memory-copy';
import { NOTICES_COPY } from '../_shared/notice-copy';
import {
  CalendarCard,
  CoachMemory,
  GoogleSignIn,
  LanguageCard,
  MyBadges,
  MyLms,
  MyPolicies,
  NoticeSwitches,
  PriorLearning,
} from '../paper/parts';
import { useShowsApps } from '../paper/use-shows-apps';
import type { SettingsProps } from '../types';
import { Disclosure } from './Disclosure';
import styles from './account.module.css';

export type Parts = SettingsProps & { phone: boolean };

/** What is kept about the person, what they have from the company, and what it tells them. */
function FromCompany({
  coachMemory,
  badges,
  notices,
  policies,
  priorLearning,
  phone,
}: Parts): JSX.Element {
  return (
    <>
      {coachMemory && (
        <Disclosure label={MEMORY.title} inline={!phone} titled>
          <CoachMemory current={coachMemory} />
        </Disclosure>
      )}
      {badges && (
        <Disclosure label={MY_BADGES} inline={!phone} titled>
          <MyBadges {...badges} />
        </Disclosure>
      )}
      {notices && (
        <Disclosure label={NOTICES_COPY.title} inline={!phone} titled>
          <NoticeSwitches items={notices} />
        </Disclosure>
      )}
      {policies && (
        <Disclosure label={MINE.title} inline={!phone} titled>
          <MyPolicies items={policies} />
        </Disclosure>
      )}
      {priorLearning && (
        <Disclosure label={PRIOR.title} inline={!phone} titled>
          <PriorLearning items={priorLearning} />
        </Disclosure>
      )}
    </>
  );
}

function Language({ language, phone }: Parts): JSX.Element | null {
  const { title } = useTexts(LANGUAGE_WORDS);
  return language ? (
    <Disclosure label={title} inline={!phone}>
      <LanguageCard {...language} />
    </Disclosure>
  ) : null;
}

/** What the person has and sets, apart from their name and the apps they connect. */
export function Services(parts: Parts): JSX.Element {
  const { google, lms, calendar, desktopApp, phone } = parts;
  const showSignIn = useShowsApps(google ? 1 : 0);
  return (
    <div className={styles.services}>
      <Language {...parts} />
      {showSignIn && (
        <Disclosure label="Sign-in" inline={!phone} titled>
          <GoogleSignIn since={google} />
        </Disclosure>
      )}
      {lms && (
        <Disclosure label={MY_LMS_TITLE} inline={!phone} titled>
          <MyLms items={lms} />
        </Disclosure>
      )}
      {calendar !== undefined && (
        <Disclosure label="Calendar" inline={!phone} initiallyOpen={calendar === 'failed'}>
          <CalendarCard calendar={calendar} />
        </Disclosure>
      )}
      <FromCompany {...parts} />
      {desktopApp && <DesktopLink />}
    </div>
  );
}
