import type { JSX } from 'react';
import { MOST_CARDS } from '../board';
import cards from '../board-courses.module.css';
import styles from '../board.module.css';
import ui from '../../paper/ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line, Shape } from '../../paper/parts';

const NUMBERS = 4;

function TopShape(): JSX.Element {
  return (
    <div className={styles.top}>
      <div className={styles.course}>
        <h2>
          <Line width="60%" />
        </h2>
        <p className={styles.about}>
          <Line width="100px" />
        </p>
        <Shape className={`${ui.button} ${styles.go}`}>
          <span style={{ visibility: 'hidden' }}>Continue</span>
        </Shape>
        <Shape className={`${styles.ring} ${styles.round}`} />
        <div className={styles.next}>
          <Shape className={styles.icon} />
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

function CardShape(): JSX.Element {
  return (
    <li className={cards.card}>
      <Shape isCover />
      <h3>
        <Line width="65%" />
      </h3>
      <div className={cards.low}>
        <Shape className={cards.state}>In progress</Shape>
      </div>
    </li>
  );
}

export function HomeLoading(): JSX.Element {
  return (
    <>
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
    </>
  );
}
