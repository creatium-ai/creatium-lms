import { CheckIcon, ChevronDownIcon, LockIcon, PlayIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { nextItemOf, type Course, type CourseItem, type CourseModule } from '../../_learning/model';
import { ModuleSteps, useOneModule } from '../_shared/ModuleSteps';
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

function ModuleName({ module: { title, items, opensAfter } }: Pick<ModuleProps, 'module'>) {
  const required = items.filter((item) => !item.optional);
  const done = required.filter((item) => item.done).length;
  const count = required.length ? `${done} of ${required.length}` : 'Optional';
  return (
    <>
      <span>{title}</span>
      <small>{opensAfter ? `Opens after ${opensAfter}` : count}</small>
    </>
  );
}

interface LessonsProps extends ModuleProps {
  id?: string;
  hidden?: boolean;
}

function Lessons({ module, next, closed, ...list }: LessonsProps): JSX.Element {
  return (
    <ul {...list}>
      {module.items.map((item) => (
        <Lesson
          key={item.id}
          item={item}
          current={next === item.id}
          closed={closed}
          after={module.opensAfter}
        />
      ))}
    </ul>
  );
}

function Folding(props: ModuleProps): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <section className={styles.module}>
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
    <section className={styles.module}>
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
      <Standing {...of} module={module} />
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
      <h2 id={id}>Lessons</h2>
      <div className={styles.card}>
        {course.outlineLayout === 'one_module' ? (
          <OneModule course={course} {...of} />
        ) : (
          course.modules.map((module) => <Each key={module.id} module={module} {...of} />)
        )}
      </div>
    </section>
  );
}
