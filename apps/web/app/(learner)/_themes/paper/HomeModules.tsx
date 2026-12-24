import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { RetryButton } from '../../../admin/_ui/StateActions';
import type { HomeCourse, HomeModule } from '../../_home/model';
import { CardPages } from './CardPages';
import { EmptyCard } from './parts';
import cards from './home-cards.module.css';
import styles from './home.module.css';

const WORDS: Partial<Record<HomeModule['state'], string>> = {
  done: 'Done',
  not_started: 'Not started',
};

interface ModuleProps {
  module: HomeModule;
  number: number;
  course: HomeCourse;
}

/** All of the card opens the module's next lesson. Upskill shows only where the person is now. */
function Module({ module, number, course }: ModuleProps): JSX.Element {
  const { title, state, percent, href } = module;
  const isCurrent = state === 'current';
  return (
    <li className={cards.card} data-current={isCurrent || undefined}>
      <span className={cards.number}>{number}</span>
      <h3>
        <ShellLink href={href} aria-current={isCurrent ? 'step' : undefined}>
          {title}
        </ShellLink>
      </h3>
      <div className={cards.low}>
        <p
          data-figure={state in WORDS ? undefined : true}
          data-quiet={state === 'not_started' || undefined}
        >
          {WORDS[state] ?? `${percent}%`}
        </p>
        {isCurrent ? (
          <ShellLink
            className={cards.upskill}
            href={course.upskillHref}
            aria-label={`Upskill in ${course.title}`}
          >
            Upskill
          </ShellLink>
        ) : null}
      </div>
      <div className={cards.meter} aria-hidden="true">
        <i style={{ width: `${percent}%` }} />
      </div>
    </li>
  );
}

/** The parts of the course in order, open on the page with the current one. */
export function HomeModules({ course }: { course: HomeCourse }): JSX.Element {
  const { modules, unit } = course;
  if (modules === null) {
    return (
      <div className={styles.none}>
        <EmptyCard icon="courses" title="The modules could not load.">
          <RetryButton />
        </EmptyCard>
      </div>
    );
  }
  const current = modules.findIndex(({ state }) => state === 'current');
  return (
    <CardPages
      label={unit}
      start={Math.max(0, current)}
      cards={modules.map((module, index) => (
        <Module key={module.id} module={module} number={index + 1} course={course} />
      ))}
    />
  );
}
