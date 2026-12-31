import type { JSX } from 'react';
import styles from '../no-courses.module.css';
import { Line, Shape } from '../parts';

/** A page that had no course the last time it showed. */
export const NoCoursesLoading = (): JSX.Element => (
  <div className={styles.page} data-empty>
    <div className={styles.top}>
      <Shape className={styles.picture} isCover />
      <div className={styles.words}>
        {/* Keeps the line of the greeting, so nothing moves when it comes. */}
        <span>&nbsp;</span>
        <h2>
          <Line width="70%" />
        </h2>
        <p>
          <Line width="85%" />
        </p>
      </div>
    </div>
  </div>
);
