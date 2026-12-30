import type { JSX } from 'react';
import { MOST_CARDS } from '../board';
import cards from '../board-courses.module.css';
import styles from '../board.module.css';
import active from '../active.module.css';
import lesson from '../next.module.css';
import search from '../search.module.css';
import ui from '../../paper/ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line, Shape } from '../../paper/parts';
import { CardShape } from './CardShape';

const NUMBERS = 4;

function TopShape(): JSX.Element {
  return (
    <div className={styles.top}>
      <div className={active.course}>
        <h2>
          <Line width="60%" />
        </h2>
        <p className={active.about}>
          <Line width="100px" />
        </p>
        <Shape className={`${ui.button} ${active.go}`}>
          <span style={{ visibility: 'hidden' }}>Continue</span>
        </Shape>
        <Shape className={`${active.ring} ${active.round}`} />
        <div className={lesson.next}>
          <Shape className={lesson.icon} />
          <b>
            <Line width="160px" />
          </b>
        </div>
      </div>
      <dl className={styles.numbers}>
        <Times count={NUMBERS}>
          <div>
            <dt>
              <Line width="70%" />
            </dt>
            <dd>
              <Line width="40%" />
            </dd>
          </div>
        </Times>
      </dl>
    </div>
  );
}

export function HomeLoading(): JSX.Element {
  return (
    <div className={styles.home}>
      <div className={search.home}>
        <Shape className={search.find} />
      </div>
      <TopShape />
      <div className={cards.courses}>
        <div className={cards.head}>
          <h2>Your courses</h2>
        </div>
        <ul className={cards.cards}>
          <Times count={MOST_CARDS}>
            <CardShape />
          </Times>
        </ul>
      </div>
    </div>
  );
}
