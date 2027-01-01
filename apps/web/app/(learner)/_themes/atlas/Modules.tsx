import { CheckIcon, ChevronDownIcon, LockIcon, PlayIcon } from '@open-lms/maker-ui';
import { Fragment, useId, useState, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { nextItemOf, type Course, type CourseItem, type CourseModule } from '../../_learning/model';
import styles from './course.module.css';

interface LessonProps {
  item: CourseItem;
  current: boolean;
  closed: boolean;
  after: string | null;
}

/** Why it cannot be opened yet, or null when it can. */
function lockOf({ done, opensAfter, condition }: CourseItem, after: string | null): string | null {
  const waits = opensAfter ?? after;
  return done || !waits ? null : (condition ?? `Opens after ${waits}`);
}

function Lesson({ item, current, closed, after }: LessonProps): JSX.Element {
  const waits = lockOf(item, after);
  const pending = waits ? LockIcon : PlayIcon;
  const Icon = item.done ? CheckIcon : pending;
  const row = (
    <>
      <span className={styles.mark} data-done={item.done} aria-hidden="true">
        <Icon size={14} />
      </span>
      <span>
        {item.title}
        <small>
          {item.kind.replace(' · ', ', ').replace('Interactive lesson', 'Interactive')}
          {item.optional && (
            <>
              , <span>Optional</span>
            </>
          )}
        </small>
        {item.done && <VisuallyHidden>Done</VisuallyHidden>}
        {waits && <small>Locked. {waits}</small>}
      </span>
    </>
  );
  return (
    <li>
      {closed || waits ? (
        <div className={styles.row}>{row}</div>
      ) : (
        <ShellLink
          className={styles.row}
          aria-current={current ? 'step' : undefined}
          href={item.href}
        >
          {row}
        </ShellLink>
      )}
    </li>
  );
}

interface ModuleProps {
  module: CourseModule;
  next?: string;
  closed: boolean;
}

function Module({ module, next, closed }: ModuleProps): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { title, items, opensAfter, textBelow } = module;
  const required = items.filter((item) => !item.optional);
  const done = required.filter((item) => item.done).length;
  const count = required.length ? `${done} of ${required.length}` : 'Optional';
  return (
    <section className={styles.module}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <span>{title}</span>
          <small>{opensAfter ? `Opens after ${opensAfter}` : count}</small>
          <ChevronDownIcon size={18} />
        </button>
      </h3>
      <ul id={id} hidden={!open}>
        {items.map((item) => (
          <Fragment key={item.id}>
            {item.textAbove && <li className={styles.between}>{item.textAbove}</li>}
            <Lesson item={item} current={next === item.id} closed={closed} after={opensAfter} />
          </Fragment>
        ))}
        {textBelow && <li className={styles.between}>{textBelow}</li>}
      </ul>
    </section>
  );
}

export function Modules({ course }: { course: Course }): JSX.Element {
  const id = useId();
  const next = nextItemOf(course)?.id;
  const closed = course.access?.ended ?? false;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>Lessons</h2>
      <div className={styles.card}>
        {course.modules.map((module) => (
          <Module key={module.id} {...{ module, next, closed }} />
        ))}
      </div>
    </section>
  );
}
