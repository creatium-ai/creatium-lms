import type { JSX } from 'react';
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

export function SettingsLoading(): JSX.Element {
  return (
    <div className={ui.pane}>
      <h1 className={ui.title}>
        <Line width="110px" />
      </h1>
      <div className={styles.columns}>
        <ProfileShape />
        <div className={styles.apps}>
          <AppsShape />
        </div>
      </div>
    </div>
  );
}
