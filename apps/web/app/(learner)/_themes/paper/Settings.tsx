'use client';

import type { JSX } from 'react';
import { SETTINGS_TITLE } from '../../_ui/routes';
import { RememberEmpty } from '../known-empty';
import type { SettingsProps } from '../types';
import { SettingsGroups, MyLms } from './parts';
import { Profile } from './Profile';
import styles from './settings.module.css';
import ui from './ui.module.css';
import { useShowsApps } from './use-shows-apps';

export function Settings({ lms, ...own }: SettingsProps): JSX.Element {
  const showsApps = useShowsApps(own.connectors.length);
  const empty = !showsApps && !own.connection;
  return (
    <div className={empty ? ui.pane : [ui.pane, styles.compact].join(' ')}>
      <h1 className={ui.title}>{SETTINGS_TITLE}</h1>
      {empty ? <Profile /> : <SettingsGroups {...own} showApps={showsApps} />}
      {lms ? <MyLms items={lms} /> : null}
      <RememberEmpty screen="settings" isEmpty={empty} />
    </div>
  );
}
