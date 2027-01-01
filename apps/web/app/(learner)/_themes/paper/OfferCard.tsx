import type { JSX } from 'react';
import { useCardTitle } from '../../_ui/useCardTitle';
import { EnrollButton, EnrollNote, type EnrollProps } from '../_shared/Enroll';
import { Cover } from './Cover';
import styles from './courses.module.css';

/** The card of a course the person is not enrolled in: the way in stands where others have a state. */
export function OfferCard(props: EnrollProps): JSX.Element {
  const { id, title, cover, state, way } = props.offer;
  const name = useCardTitle<HTMLElement>(title);
  return (
    <li className={styles.card} data-course={id}>
      <Cover title={title} picture={cover} isLazy />
      <div className={styles.text}>
        {name.onTitle(<b {...name.title}>{title}</b>)}
        <div className={styles.offer}>
          <EnrollButton {...props} />
          <EnrollNote state={state} way={way} />
        </div>
      </div>
    </li>
  );
}
