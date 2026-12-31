import type { JSX } from 'react';
import cards from '../card.module.css';
import styles from '../state.module.css';
import { Line, Shape } from '../../paper/parts';

/** A course on the home, or on the page with all of them. */
export function CardShape(): JSX.Element {
  return (
    <li className={cards.card}>
      <Shape isCover />
      <h3>
        <Line width="65%" />
      </h3>
      <div className={styles.low}>
        <Shape className={styles.state}>In progress</Shape>
      </div>
    </li>
  );
}
