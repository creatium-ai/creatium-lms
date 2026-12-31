import type { JSX } from 'react';
import styles from '../../learner/notifications/inbox.module.css';
import { Line, Shape, Times } from './pieces';

const MESSAGES = 4;

function MessageShape(): JSX.Element {
  return (
    <li>
      <div className={styles.card}>
        <span className={styles.title}>
          <Line width="180px" />
        </span>
        <span className={styles.message}>
          <Line width="75%" />
        </span>
        <time>
          <Line width="60px" />
        </time>
      </div>
    </li>
  );
}

export function NotificationsLoading(): JSX.Element {
  return (
    <div className={styles.inbox}>
      <div className={styles.tools}>
        <Shape className={styles.back} />
      </div>
      <h1>
        <Line width="190px" />
      </h1>
      <ul>
        <Times count={MESSAGES}>
          <MessageShape />
        </Times>
      </ul>
    </div>
  );
}
