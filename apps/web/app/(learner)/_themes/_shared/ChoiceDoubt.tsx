import type { JSX } from 'react';
import styles from './choice-doubt.module.css';

interface ChoiceDoubtProps {
  isUnsure: boolean;
  className?: string;
}

/** Says that the active course may be another one next time. Empty, it takes no room. */
export const ChoiceDoubt = ({ isUnsure, className }: ChoiceDoubtProps): JSX.Element => (
  <div aria-live="polite" className={styles.doubt}>
    {isUnsure ? (
      <p className={className}>Your choice may not be saved. It counts for this visit.</p>
    ) : null}
  </div>
);
