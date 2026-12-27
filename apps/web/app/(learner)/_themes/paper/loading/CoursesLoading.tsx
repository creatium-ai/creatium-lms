import type { JSX } from 'react';
import styles from '../courses.module.css';
import ui from '../ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line, Shape } from '../parts';

/** Enough to reach the end of a common screen. */
const CARDS = 6;
const TABS = 4;

function CardShape(): JSX.Element {
  return (
    <li className={styles.card}>
      <Shape isCover />
      <div className={styles.text}>
        <b>
          <Line width="60%" />
        </b>
        <div className={styles.facts}>
          <p className={styles.status}>
            <Line width="75%" />
          </p>
        </div>
        <Shape className={styles.pick}>Make active</Shape>
      </div>
    </li>
  );
}

function FiltersShape(): JSX.Element {
  return (
    <div className={styles.filters}>
      <div className={styles.tabs}>
        <Times count={TABS}>
          <span data-tab>
            <Line width="60px" />
          </span>
        </Times>
      </div>
      <Shape className={styles.find} />
    </div>
  );
}

export function CoursesLoading(): JSX.Element {
  return (
    <div className={`${ui.pane} ${styles.courses}`}>
      <h1 className={ui.title}>
        <Line width="160px" />
      </h1>
      <div className={styles.listed}>
        <FiltersShape />
        <ul className={styles.cards}>
          <Times count={CARDS}>
            <CardShape />
          </Times>
        </ul>
      </div>
    </div>
  );
}
