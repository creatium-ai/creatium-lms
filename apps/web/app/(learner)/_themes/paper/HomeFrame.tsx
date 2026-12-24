import type { JSX, ReactNode } from 'react';
import styles from './home.module.css';
import ui from './ui.module.css';

interface HomeFrameProps {
  course: ReactNode;
  /** Null when there are none: the course is then a wide banner. */
  modules: ReactNode;
  /** Null where no coach is set: the course then takes its height. */
  coach: ReactNode;
}

/** Where the course, its modules and the coach stand on the home. */
export function HomeFrame({ course, modules, coach }: HomeFrameProps): JSX.Element {
  return (
    <div
      className={`${ui.pane} ${styles.home}`}
      data-coach={coach === null ? 'off' : 'on'}
      data-modules={modules === null ? 'off' : 'on'}
    >
      {course}
      {modules}
      {coach}
    </div>
  );
}
