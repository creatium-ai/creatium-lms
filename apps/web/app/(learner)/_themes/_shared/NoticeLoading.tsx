import type { JSX } from 'react';
import { Line, Shape } from './pieces';
import { useLook } from './look';

export function NoticeLoading(): JSX.Element {
  const { emptyCard: styles } = useLook();
  return (
    <div className={styles.card}>
      <Shape className={styles.icon} />
      <h1>
        <Line width="120px" />
      </h1>
      <p>
        <Line width="250px" />
      </p>
    </div>
  );
}
