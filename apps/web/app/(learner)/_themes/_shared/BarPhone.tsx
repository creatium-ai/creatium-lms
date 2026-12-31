import type { JSX, ReactNode } from 'react';
import { PhoneApp } from '../../../_phone/PhoneApp';
import styles from './bar-phone.module.css';

/** Beside the account in the bar of the home. The colors are those of the theme around it. */
export function BarPhone({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className={styles.place} data-bar-phone="">
      <PhoneApp className={styles.button}>{children}</PhoneApp>
    </div>
  );
}
