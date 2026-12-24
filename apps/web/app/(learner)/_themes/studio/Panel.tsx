import type { JSX, ReactNode } from 'react';
import { PlainLessons } from '../../_course/look';
import styles from './panel.module.css';
import ui from './ui.module.css';

/** What the shared course player sits on. It also gives the player the colors of dark glass. */
export function Panel({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className={`${ui.pane} ${styles.panel}`}>
      <PlainLessons>{children}</PlainLessons>
    </div>
  );
}
