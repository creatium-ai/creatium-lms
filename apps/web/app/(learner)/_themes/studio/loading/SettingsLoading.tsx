import type { JSX } from 'react';
import styles from '../settings.module.css';
import ui from '../ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line, Shape } from '../parts';

const APPS = 10;

export function SettingsLoading(): JSX.Element {
  return (
    <div className={ui.pane}>
      <div>
        <h1 className={ui.title}>
          <Line width="110px" />
        </h1>
        <p className={ui.lead}>
          <Shape isText>Connect your work so practice matches your day</Shape>
        </p>
      </div>
      <ul className={`${ui.rows} ${styles.pairs}`}>
        <Times count={APPS}>
          <li className={ui.row}>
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
