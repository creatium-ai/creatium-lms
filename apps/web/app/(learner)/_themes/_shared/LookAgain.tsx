import type { JSX } from 'react';
import { LOOK_AGAIN } from '../../_client/what-is-stored';
import { Press } from './Press';
import styles from './calendar-link.module.css';

interface LookAgainProps {
  busy: boolean;
  onLook: () => void;
}

/** Beside a change of which nobody knows whether it was saved. */
export function LookAgain({ busy, onLook }: LookAgainProps): JSX.Element {
  return (
    <div className={styles.actions}>
      <Press label={LOOK_AGAIN} busy={busy} onPress={onLook} />
    </div>
  );
}
