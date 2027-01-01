import type { JSX } from 'react';
import { Cover } from '../paper/Cover';
import { EnrollButton, EnrollNote, type EnrollProps } from '../_shared/Enroll';
import card from './card.module.css';
import styles from './state.module.css';

/** The card of a course the person is not enrolled in: the way in stands where others have a state. */
export function OfferCard(props: EnrollProps): JSX.Element {
  const { id, title, cover, state, way } = props.offer;
  return (
    <li className={card.card} data-course={id}>
      <Cover title={title} picture={cover} isLazy />
      <h3 title={title}>
        <span>{title}</span>
      </h3>
      <div className={styles.low}>
        <EnrollButton {...props} />
        <EnrollNote state={state} way={way} />
      </div>
    </li>
  );
}
