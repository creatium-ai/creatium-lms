import type { JSX } from 'react';
import styles from '../lesson.module.css';
import { Panel } from '../Panel';
import { Line, Shape } from '../parts';
import loading from './loading.module.css';

export const ItemLoading = (): JSX.Element => (
  <Panel>
    <div className={styles.lesson} data-lesson>
      <div className={styles.behind} />
      <div className={styles.window}>
        <Shape className={styles.leave} />
        <div className={styles.player}>
          <Shape className={loading.lesson} />
        </div>
      </div>
      <div className={styles.under}>
        <div className={styles.standing}>
          <p>
            <Line width="150px" />
          </p>
        </div>
      </div>
    </div>
  </Panel>
);
