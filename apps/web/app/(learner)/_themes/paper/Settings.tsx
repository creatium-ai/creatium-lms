import type { JSX } from 'react';
import { SETTINGS_TITLE } from '../../_ui/routes';
import type { SettingsProps } from '../types';
import { CoachMemory, Connectors, MyLms } from './parts';
import { Profile } from './Profile';
import styles from './settings.module.css';
import ui from './ui.module.css';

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

/** Who the person is with their LMSs, then the accounts they connect. */
export function Settings({ lms, ...own }: SettingsProps): JSX.Element {
  return (
    <div className={ui.pane}>
      <h1 className={ui.title}>{SETTINGS_TITLE}</h1>
      <div className={styles.columns}>
        <div className={styles.own}>
          <Profile />
          {lms ? <MyLms items={lms} /> : null}
        </div>
        <div className={styles.stack}>
          <Apps {...own} />
          {own.coachMemory ? <CoachMemory current={own.coachMemory} /> : null}
        </div>
      </div>
    </div>
  );
}
