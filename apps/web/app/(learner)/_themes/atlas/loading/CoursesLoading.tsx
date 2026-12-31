import type { JSX } from 'react';
import cards from '../board-courses.module.css';
import styles from '../courses.module.css';
import search from '../search.module.css';
import screen from '../screen.module.css';
import ui from '../../paper/ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line, Shape } from '../../paper/parts';
import { CardShape } from './CardShape';

/** Enough to reach the end of a common screen. */
const CARDS = 8;

export function CoursesLoading(): JSX.Element {
  return (
    <div className={`${ui.pane} ${screen.screen} ${screen.courses}`}>
      <h1 className={ui.title}>Courses</h1>
      <div className={styles.listed}>
        <div className={styles.filters}>
          <div className={cards.tabs}>
            <Line width="260px" />
          </div>
          <Shape className={search.find} />
        </div>
        <ul className={cards.cards}>
          <Times count={CARDS}>
            <CardShape />
          </Times>
        </ul>
      </div>
    </div>
  );
}
