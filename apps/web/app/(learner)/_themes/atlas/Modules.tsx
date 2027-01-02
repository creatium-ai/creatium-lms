import { CheckIcon, ChevronDownIcon, LockIcon } from '@open-lms/maker-ui';
import { Fragment, useId, useState, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { LockReason } from '../../_learning/LockReason';
import {
  isLocked,
  nextItemOf,
  type Course,
  type CourseItem,
  type CourseModule,
} from '../../_learning/model';
import { ModuleSteps, useOneModule } from '../_shared/ModuleSteps';
import styles from './course.module.css';

const MARK = 17;

interface LessonProps {
  item: CourseItem;
  current: boolean;
  closed: boolean;
  after: string | null;
}

/** Whether it cannot be opened yet: because of itself, or of its module. */
const waitsFor = (item: CourseItem, after: string | null): boolean =>
  isLocked(item) || (after !== null && !item.done);

/** Its name, and what it waits for. */
function LessonWords({ item, after }: Pick<LessonProps, 'item' | 'after'>): JSX.Element {
  const waits = waitsFor(item, after);
  return (
    <span>
      {item.title}
      {item.optional && <small>Optional</small>}
      {(waits || item.opensAt) && (
        <small>
          {waits && 'Locked. '}
          <LockReason item={{ ...item, opensAfter: item.opensAfter ?? after ?? undefined }} />
        </small>
      )}
    </span>
  );
}

function Lesson({ item, current, closed, after }: LessonProps): JSX.Element {
  const waits = waitsFor(item, after);
  const row = (
    <>
      <LessonWords item={item} after={after} />{' '}
      <small className={styles.kind}>
        {item.kind.replace(' · ', ', ').replace('Interactive lesson', 'Interactive')}
      </small>
      <span className={styles.mark} data-done={item.done || undefined}>
        {item.done && (
          <>
            <CheckIcon size={MARK} />
            <VisuallyHidden>Done</VisuallyHidden>
          </>
        )}
        {waits && !item.done && <LockIcon size={MARK} />}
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
  number: number;
  next?: string;
  closed: boolean;
}

function ModuleName({ module, number }: Pick<ModuleProps, 'module' | 'number'>): JSX.Element {
  const { title, items, opensAfter } = module;
  const required = items.filter((item) => !item.optional);
  const done = required.filter((item) => item.done).length;
  const count = required.length ? `${done} of ${required.length}` : 'Optional';
  return (
    <>
      <span>
        <b className={styles.number} aria-hidden="true">
          Module {number}
        </b>{' '}
        {title}
      </span>
      <small>{opensAfter ? `Opens after ${opensAfter}` : count}</small>
    </>
  );
}

interface LessonsProps extends Omit<ModuleProps, 'number'> {
  id?: string;
  hidden?: boolean;
}

function Lessons({ module, next, closed, id, hidden }: LessonsProps): JSX.Element {
  return (
    <ul id={id} hidden={hidden}>
      {module.items.map((item) => (
        <Fragment key={item.id}>
          {item.textAbove && <li className={styles.between}>{item.textAbove}</li>}
          <Lesson
            item={item}
            current={next === item.id}
            closed={closed}
            after={module.opensAfter}
          />
        </Fragment>
      ))}
      {module.textBelow && <li className={styles.between}>{module.textBelow}</li>}
    </ul>
  );
}

function Folding(props: ModuleProps): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <section className={`${styles.card} ${styles.module}`}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <ModuleName {...props} />
          <ChevronDownIcon size={18} />
        </button>
      </h3>
      <Lessons {...props} id={id} hidden={!open} />
    </section>
  );
}

/** Its lessons are always there. */
function Standing(props: ModuleProps): JSX.Element {
  return (
    <section className={`${styles.card} ${styles.module}`}>
      <h3 tabIndex={-1}>
        <span data-head>
          <ModuleName {...props} />
        </span>
      </h3>
      <Lessons {...props} />
    </section>
  );
}

type OfCourse = Pick<ModuleProps, 'next' | 'closed'> & { course: Course };

function OneModule({ course, ...of }: OfCourse): JSX.Element | null {
  const one = useOneModule(course);
  const module = course.modules[one.at];
  return module === undefined ? null : (
    <div ref={one.place}>
      <Standing {...of} module={module} number={one.at + 1} />
      <ModuleSteps {...one} modules={course.modules} />
    </div>
  );
}

export function Modules({ course }: { course: Course }): JSX.Element {
  const id = useId();
  const of = { next: nextItemOf(course)?.id, closed: course.access?.ended ?? false };
  const Each = course.outlineLayout === 'lessons' ? Standing : Folding;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>Curriculum</h2>
      <div className={styles.modules}>
        {course.outlineLayout === 'one_module' ? (
          <OneModule course={course} {...of} />
        ) : (
          course.modules.map((module, index) => (
            <Each key={module.id} module={module} number={index + 1} {...of} />
          ))
        )}
      </div>
    </section>
  );
}
