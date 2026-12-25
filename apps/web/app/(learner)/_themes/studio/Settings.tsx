import type { JSX } from 'react';
import { SETTINGS_TITLE } from '../../_ui/routes';
import type { SettingsProps } from '../types';
import { RememberEmpty } from '../known-empty';
import { Connectors, SettingsGroups, MyLms } from './parts';
import styles from './settings.module.css';
import ui from './ui.module.css';

/** What a person sets for themselves: their own accounts, then their LMSs. */
export function Settings({ lms, ...own }: SettingsProps): JSX.Element {
  return (
    <div className={[ui.pane, styles.compact].join(' ')}>
      <div>
        <h1 className={ui.title}>{SETTINGS_TITLE}</h1>
        <p className={ui.lead}>Connect your work so practice matches your day</p>
      </div>
      {own.connectors.length || own.connection ? (
        <SettingsGroups {...own} showApps={own.connectors.length > 0} />
      ) : (
        <Connectors {...own} />
      )}
      {lms ? <MyLms items={lms} /> : null}
      <RememberEmpty
        screen="settings"
        isEmpty={!lms && !own.connection && own.connectors.length === 0}
      />
    </div>
  );
}
