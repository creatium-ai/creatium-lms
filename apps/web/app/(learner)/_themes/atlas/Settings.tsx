'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { initialsOf } from '@open-lms/maker-ui';
import { useContext, useState, type JSX, type ReactNode } from 'react';
import { DesktopLink } from '../../../_desktop/DesktopLink';
import { useTexts } from '../../../_language/LanguageProvider';
import { LANGUAGE_WORDS } from '../../../_language/words';
import { MY_LMS_PATH, MY_LMS_TITLE } from '../../../_lms/paths';
import { MINE as MY_BADGES } from '../../../_badges/copy';
import { MINE } from '../../../_policies/copy';
import { PRIOR } from '../../../_prior-learning/copy';
import { ADMIN_HOME } from '../../../admin/_menu/menu';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { LEARNER_HOME, SETTINGS_TITLE } from '../../_ui/routes';
import { useSelf } from '../_shared/account-context';
import { ConnectedCount } from '../_shared/ConnectorNews';
import { NOTICES_COPY } from '../_shared/notice-copy';
import { RememberEmpty } from '../known-empty';
import {
  CalendarCard,
  Connectors,
  DownloadMyData,
  GoogleSignIn,
  MyBadges,
  LanguageCard,
  MyLms,
  MyPolicies,
  PriorLearning,
  NoticeSwitches,
} from '../paper/parts';
import { Profile } from '../paper/Profile';
import paper from '../paper/settings.module.css';
import ui from '../paper/ui.module.css';
import { useShowsApps } from '../paper/use-shows-apps';
import type { SettingsProps } from '../types';
import { PHONE } from './CourseSearch';
import { Disclosure } from './Disclosure';
import { SignOutPath } from './Frame';
import styles from './account.module.css';
import glass from './disclosure.module.css';

interface DetailsProps {
  name: string;
  email?: string;
  editing: boolean;
  children: ReactNode;
}

function Details({ name, email, editing, children }: DetailsProps): JSX.Element {
  return (
    <>
      <div className={styles.identity}>
        <span aria-hidden="true">{initialsOf(name)}</span>
        <h2>{name}</h2>
        {email && <p>{email}</p>}
      </div>
      <div className={glass.card}>
        <Disclosure label="Your details" initiallyOpen={editing}>
          {children}
        </Disclosure>
      </div>
    </>
  );
}

interface LinksProps {
  download: ReactNode;
  hasMessage: boolean;
}

function AccountLinks({ download, hasMessage }: LinksProps): JSX.Element | null {
  const person = useSelf();
  const path = useContext(SignOutPath);
  if (!person) {
    return null;
  }
  return (
    <>
      <div className={styles.links}>
        <Disclosure label="Your data" initiallyOpen={hasMessage}>
          {download}
        </Disclosure>
        {person.hasAdminAccess && <ShellLink href={ADMIN_HOME}>Admin area</ShellLink>}
        {person.manyLms && <ShellLink href={MY_LMS_PATH}>{MY_LMS_TITLE}</ShellLink>}
      </div>
      {path && (
        <form action={path} method="post" className={styles.exit}>
          <input type="hidden" name="returnTo" value={LEARNER_HOME} />
          <button type="submit">Sign out</button>
        </form>
      )}
    </>
  );
}

type Parts = SettingsProps & { phone: boolean };

/** What the person has from the company, and what it tells them. */
function FromCompany({ badges, notices, policies, priorLearning, phone }: Parts): JSX.Element {
  return (
    <>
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

function Services(parts: Parts): JSX.Element {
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

function Apps({ connectors, justConnected, phone }: Parts): JSX.Element {
  const [count, setCount] = useState<number>();
  return (
    <div className={styles.apps}>
      <Disclosure
        label="Connected apps"
        count={count}
        inline={!phone}
        initiallyOpen={!!justConnected}
      >
        <section className={`${paper.card} ${paper.about}`} aria-label="Your apps">
          <h2>Your apps</h2>
          {connectors.length > 0 && <p className={paper.lead}>Connect the ones you use at work.</p>}
          <ConnectedCount value={phone ? setCount : null}>
            <Connectors connectors={connectors} justConnected={justConnected} />
          </ConnectedCount>
        </section>
      </Disclosure>
    </div>
  );
}

export function Settings(props: SettingsProps): JSX.Element {
  const phone = useMediaQuery(PHONE);
  const apps = useShowsApps(props.connectors.length);
  return (
    <div className={`${ui.pane} ${styles.account}`}>
      {phone ? (
        <VisuallyHidden as="h1">{SETTINGS_TITLE}</VisuallyHidden>
      ) : (
        <h1 className={ui.title}>{SETTINGS_TITLE}</h1>
      )}
      <DownloadMyData>
        {(download, hasMessage) => (
          <>
            <div className={`${paper.columns} ${styles.columns}`}>
              <div className={`${paper.own} ${styles.own}`}>
                <Profile Details={phone ? Details : undefined} download={download} />
                <Services {...props} phone={phone} />
              </div>
              {apps && <Apps {...props} phone={phone} />}
            </div>
            {phone && <AccountLinks download={download} hasMessage={hasMessage} />}
          </>
        )}
      </DownloadMyData>
      <RememberEmpty screen="settings" isEmpty={!apps} />
    </div>
  );
}
