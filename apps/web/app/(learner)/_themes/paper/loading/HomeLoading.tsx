import type { JSX } from 'react';
import { CARDS_ON_A_PAGE } from '../CardPages';
import pages from '../card-pages.module.css';
import cards from '../home-cards.module.css';
import course from '../home-course.module.css';
import styles from '../home.module.css';
import { HomeFrame } from '../HomeFrame';
import ui from '../ui.module.css';
import { Times } from '../../_shared/pieces';
import { Line, Shape } from '../parts';

function CourseShape(): JSX.Element {
  return (
    <div className={course.course}>
      <Shape className={course.picture} isCover />
      <div className={course.about}>
        <div className={course.name}>
          <h2>
            <Line width="170px" />
          </h2>
        </div>
        <p>
          <Line width="80px" />
        </p>
        <Shape className={course.meter} />
        <Shape className={`${ui.button} ${course.go}`}>Continue</Shape>
      </div>
    </div>
  );
}

function CoachShape(): JSX.Element {
  return (
    <div className={styles.coach}>
      <Shape className={styles.face} />
      <Line width="130px" />
    </div>
  );
}

function ModuleShape({ isQuiet }: { isQuiet?: boolean }): JSX.Element {
  return (
    <li className={cards.card}>
      <Shape className={cards.number}>1</Shape>
      <h3>
        <Line width="70%" />
      </h3>
      <div className={cards.low}>
        <p data-quiet={isQuiet}>
          <Line width="64px" />
        </p>
      </div>
      <Shape className={cards.meter} />
    </li>
  );
}

/** One the person is on, and the others not started. */
function ModuleShapes(): JSX.Element {
  return (
    <div className={pages.pages}>
      <ul className={pages.list}>
        <ModuleShape />
        <Times count={CARDS_ON_A_PAGE - 1}>
          <ModuleShape isQuiet />
        </Times>
      </ul>
    </div>
  );
}

export function HomeLoading({ hasCoach = false }: { hasCoach?: boolean }): JSX.Element {
  return (
    <HomeFrame
      course={<CourseShape />}
      modules={<ModuleShapes />}
      coach={hasCoach ? <CoachShape /> : null}
    />
  );
}
