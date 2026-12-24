import type { JSX } from 'react';
import { Times } from '../../_shared/pieces';
import styles from '../course.module.css';
import { Line, Shape } from '../parts';
import ui from '../ui.module.css';

const ROWS = 5;

/** A course made of modules. One of a single item opens in the player, which is not known yet. */
export function CourseLoading(): JSX.Element {
  return (
    <div className={`${ui.pane} ${styles.course}`}>
      <div className={styles.head}>
        <div className={styles.name}>
          <h1>
            <Line width="50%" />
          </h1>
          <p>
            <Line width="90px" />
          </p>
        </div>
        <div className={styles.tabs}>
          {['All', 'Coaches', 'Roleplay'].map((label) => (
            <Shape key={label}>{label}</Shape>
          ))}
        </div>
      </div>
      <ol className={styles.rows}>
        <Times count={ROWS}>
          <li>
            <div className={styles.row}>
              <Shape className={styles.number} />
              <span className={styles.title}>
                <Line width="60%" />
              </span>
              <Shape className={styles.start}>Start</Shape>
            </div>
          </li>
        </Times>
      </ol>
    </div>
  );
}
