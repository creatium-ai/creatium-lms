import type { JSX } from 'react';
import ui from '../ui.module.css';
import styles from '../upskill.module.css';
import { Times } from '../../_shared/pieces';
import { ItemRow, Line, Shape } from '../parts';

const ROWS = 4;

export function UpskillLoading(): JSX.Element {
  return (
    <div className={`${ui.pane} ${styles.upskill}`}>
      <div className={styles.head}>
        <div className={styles.name}>
          <h1 className={ui.title}>
            <Line width="50%" />
          </h1>
        </div>
        <div className={`${ui.pills} ${styles.tabs}`}>
          {['Courses', 'Coaches', 'Roleplay', 'Assessments'].map((label) => (
            <Shape key={label} className={`${ui.pill} ${styles.tab}`}>
              {label}
            </Shape>
          ))}
        </div>
      </div>
      <ol className={ui.rows}>
        <Times count={ROWS}>
          <ItemRow />
        </Times>
      </ol>
    </div>
  );
}
