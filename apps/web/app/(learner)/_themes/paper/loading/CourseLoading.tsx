import type { JSX } from 'react';
import styles from '../course.module.css';
import list from '../curriculum.module.css';
import ui from '../ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line } from '../parts';

const MODULES = 3;

function HeroShape(): JSX.Element {
  return (
    <div className={styles.hero}>
      <div className={styles.words}>
        <h1 className={ui.title}>
          <Line width="80%" />
        </h1>
        <p className={`${styles.summary} ${styles.wide}`}>
          <Line width="90%" />
        </p>
        <p className={styles.facts}>
          <Line width="110px" />
        </p>
        <div className={styles.go}>
          <span data-go className={ui.button}>
            <Line width="60px" />
          </span>
        </div>
      </div>
    </div>
  );
}

/** Closed, as every module of the page starts. */
function ModuleShape(): JSX.Element {
  return (
    <div data-head>
      <span className={list.head}>
        <span className={list.number}>
          <Line width="62px" />
        </span>
        <span className={list.title}>
          <Line width="40%" />
        </span>
      </span>
    </div>
  );
}

/** A course made of modules. One of a single item opens in the player, which is not known yet. */
export function CourseLoading(): JSX.Element {
  return (
    <div className={`${ui.pane} ${styles.course}`}>
      <HeroShape />
      <div className={list.sheet}>
        <h2>
          <Line width="100px" />
        </h2>
        <Times count={MODULES}>
          <div className={list.module}>
            <ModuleShape />
          </div>
        </Times>
      </div>
    </div>
  );
}
