import type { JSX, ReactNode } from 'react';
import lms from '../my-lms.module.css';
import profile from '../profile.module.css';
import styles from '../settings.module.css';
import ui from '../ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line, Shape } from '../parts';

const APPS = 4;

function ProfileShape(): JSX.Element {
  return (
    <div className={profile.card}>
      <Shape className={profile.face} />
      <div className={profile.who}>
        <h2>
          <Line width="130px" />
        </h2>
        <p className={profile.email}>
          <Line width="170px" />
        </p>
      </div>
      <Shape className={`${ui.button} ${profile.edit}`}>Edit</Shape>
    </div>
  );
}

function CalendarShape(): JSX.Element {
  return (
    <div className={lms.panel}>
      <div className={lms.head}>
        <h2>
          <Line width="190px" />
        </h2>
      </div>
      <p>
        <Line width="100%" />
      </p>
      <Shape className={ui.button}>Make a link</Shape>
    </div>
  );
}

function AppsShape(): JSX.Element {
  return (
    <div className={`${styles.card} ${styles.about}`}>
      <h2>
        <Line width="100px" />
      </h2>
      <p className={styles.lead}>
        <Line width="230px" />
      </p>
      <ul className={styles.list}>
        <Times count={APPS}>
          <li className={styles.app}>
            <Shape className={styles.logo} />
            <span className={ui.text}>
              <b>
                <Line width="110px" />
              </b>
            </span>
            <Shape className={`${ui.button} ${styles.action}`}>Connect</Shape>
          </li>
        </Times>
      </ul>
    </div>
  );
}

function SettingsShape({ children }: { children?: ReactNode }): JSX.Element {
  return (
    <div className={ui.pane}>
      <h1 className={ui.title}>
        <Line width="110px" />
      </h1>
      <div className={styles.columns}>
        <div className={styles.own}>
          <ProfileShape />
          <CalendarShape />
        </div>
        {children}
      </div>
    </div>
  );
}

export const SettingsLoading = (): JSX.Element => (
  <SettingsShape>
    <AppsShape />
  </SettingsShape>
);

/** For someone whose company has turned on no apps. */
export const NoAppsLoading = (): JSX.Element => <SettingsShape />;
