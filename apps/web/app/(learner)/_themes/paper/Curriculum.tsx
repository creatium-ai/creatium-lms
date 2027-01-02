import { CheckIcon, LockIcon } from '@open-lms/maker-ui';
import { Fragment, useId, useState, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { lessonsText } from '../../_learning/lessons-text';
import { LockReason } from '../../_learning/LockReason';
import {
  isLocked,
  nextItemOf,
  type Course,
  type CourseItem,
  type CourseModule,
} from '../../_learning/model';
import styles from './curriculum.module.css';
import { LessonIcon } from './LessonIcon';

const CHECK = 17;

interface LessonProps {
  item: CourseItem;
  isNext: boolean;
  opensAfter: string | null;
  /** The person's access ended: nothing is a link. */
  isClosed: boolean;
}

function actionOf({ item, isNext }: Pick<LessonProps, 'item' | 'isNext'>): string {
  if (item.started && !item.done) {
    return 'Continue';
  }
  return isNext ? 'Start' : 'Open';
}

/** The link lies over the whole line. What waits for another one, or has closed, has none. */
function LessonName({ item, isNext, opensAfter, isClosed }: LessonProps): JSX.Element {
  const waits = (opensAfter !== null && !item.done) || isLocked(item);
  if (isClosed || waits) {
    return <b>{item.title}</b>;
  }
  return (
    <ShellLink
      href={item.href}
      aria-label={`${actionOf({ item, isNext })} ${item.title}${item.done ? ' again' : ''}`}
      aria-current={isNext ? 'step' : undefined}
    >
      <b>{item.title}</b>
    </ShellLink>
  );
}

function Lesson(props: LessonProps): JSX.Element {
  const { item, isNext } = props;
  return (
    <li className={styles.lesson} data-next={isNext}>
      <span className={styles.kind}>
        {item.opensAfter ? <LockIcon size={CHECK} /> : <LessonIcon kind={item.kind} />}
      </span>
      <span className={styles.name}>
        <LessonName {...props} />
        <small>{item.kind}</small>
        {item.optional && (
          <small data-optional>
            <span> · </span>Optional
          </small>
        )}
        {item.opensAfter || item.opensAt ? (
          <small className={styles.waits}>
            {item.opensAfter ? <VisuallyHidden>Locked. </VisuallyHidden> : null}
            <LockReason item={item} />
          </small>
        ) : null}
      </span>
      {item.done ? (
        <span className={styles.done}>
          <CheckIcon size={CHECK} />
          <VisuallyHidden>Done</VisuallyHidden>
        </span>
      ) : null}
    </li>
  );
}

/** How far a module is, or what comes before it. */
function standingOf(module: CourseModule): string {
  const { items: all, opensAfter } = module;
  const items = all.filter((item) => !item.optional);
  if (!items.length) {
    return 'Optional';
  }
  const done = items.filter((item) => item.done).length;
  if (done === items.length) {
    return 'Done';
  }
  if (opensAfter !== null) {
    return `Opens after ${opensAfter}`;
  }
  const lessons = lessonsText(items.length, [module]);
  return done === 0 ? lessons : `${done} of ${lessons}`;
}

interface ModuleProps {
  module: CourseModule;
  number: number;
  nextId: string | undefined;
  /** The only module there is starts open. */
  alone: boolean;
  isClosed: boolean;
}

type LessonsProps = Pick<ModuleProps, 'module' | 'nextId' | 'isClosed'> & {
  id: string;
  hidden: boolean;
};

/** Its lessons, with what the author wrote between them. */
function Lessons({ module, nextId, isClosed, ...list }: LessonsProps): JSX.Element {
  return (
    <ul {...list}>
      {module.items.map((item) => (
        <Fragment key={item.id}>
          {item.textAbove && <li className={styles.between}>{item.textAbove}</li>}
          <Lesson
            item={item}
            isNext={item.id === nextId}
            opensAfter={module.opensAfter}
            isClosed={isClosed}
          />
        </Fragment>
      ))}
      {module.textBelow && <li className={styles.between}>{module.textBelow}</li>}
    </ul>
  );
}

function Module({ module, number, nextId, alone, isClosed }: ModuleProps): JSX.Element {
  const list = useId();
  const [open, setOpen] = useState(alone);
  const standing = standingOf(module);
  const isDone = standing === 'Done';
  const isCount = /lessons?$/.test(standing) && !standing.startsWith('Opens');
  return (
    <section className={styles.module}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={list}
          onClick={() => setOpen(!open)}
        >
          <span className={styles.number} data-done={isDone} aria-hidden="true">
            {isDone ? <CheckIcon size={CHECK} /> : number}
          </span>
          <span className={styles.title}>{module.title}</span>{' '}
          <small data-count={isCount || undefined}>{standing}</small>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h3>
      <Lessons {...{ module, nextId, isClosed }} id={list} hidden={!open} />
    </section>
  );
}

/** Every module, closed until it is pressed. The button above goes on with the next lesson. */
export function Curriculum({ course: { modules, access } }: { course: Course }): JSX.Element {
  const title = useId();
  const nextId = nextItemOf({ modules, access })?.id;
  return (
    <section className={styles.sheet} aria-labelledby={title}>
      <h2 id={title}>Curriculum</h2>
      {modules.map((module, index) => (
        <Module
          key={module.id}
          module={module}
          number={index + 1}
          nextId={nextId}
          alone={modules.length === 1}
          isClosed={access?.ended ?? false}
        />
      ))}
    </section>
  );
}
