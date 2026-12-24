import type { JSX } from 'react';
import { SETTINGS_TITLE } from '../../_ui/routes';
import type { SettingsProps } from '../types';
import { Connectors, McpConnections } from './parts';
import { Profile } from './Profile';
import styles from './settings.module.css';
import ui from './ui.module.css';

function Apps(own: Omit<SettingsProps, 'connection'>): JSX.Element {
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

/** Who the person is, the accounts they connect, then the assistants they may use. */
export function Settings({ connection, ...own }: SettingsProps): JSX.Element {
  // With only an assistant to offer, a line that there are no apps would say nothing useful.
  const hasApps = own.connectors.length > 0 || !connection;
  return (
    <div className={ui.pane}>
      <h1 className={ui.title}>{SETTINGS_TITLE}</h1>
      <div className={styles.columns}>
        <Profile />
        <div className={styles.apps}>
          {hasApps ? <Apps {...own} /> : null}
          {connection ? (
            <McpConnections url={connection.url} providers={connection.providers} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
