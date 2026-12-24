import type { JSX, ReactNode } from 'react';
import { LessonsIn } from '../../_course/look';
import { Lesson } from './Lesson';
import styles from './panel.module.css';
import ui from './ui.module.css';

/** What a shared screen sits on. It also gives the player the colors of dark glass. */
export function Panel({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className={`${ui.pane} ${styles.panel}`}>
      <LessonsIn frame={Lesson}>{children}</LessonsIn>
    </div>
  );
}
