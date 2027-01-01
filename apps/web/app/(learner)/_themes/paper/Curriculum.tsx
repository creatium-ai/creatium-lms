import { Fragment, useId, useState, type JSX, type ReactNode } from 'react';
import { lessonsText } from '../../_learning/lessons-text';
import { nextItemOf, type Course, type CourseModule } from '../../_learning/model';
import { ModuleSteps, useOneModule } from '../_shared/ModuleSteps';
import styles from './curriculum.module.css';
import { Lesson } from './CurriculumLesson';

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
  isClosed: boolean;
}

/** Its number, its name and how far it is. */
function ModuleName({ module, number }: Pick<ModuleProps, 'module' | 'number'>): JSX.Element {
  const standing = standingOf(module);
  const isCount = /lessons?$/.test(standing) && !standing.startsWith('Opens');
  return (
    <>
      <span className={styles.head}>
        <span className={styles.number} aria-hidden="true">
          Module {number}
        </span>
        <span className={styles.title}>{module.title}</span>
      </span>{' '}
      <small data-count={isCount || undefined}>{standing}</small>
    </>
  );
}

interface LessonsProps extends Pick<ModuleProps, 'module' | 'nextId' | 'isClosed'> {
  id?: string;
  hidden?: boolean;
}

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

/** Opens and closes. The only module there is starts open. */
function Folding({ alone, ...props }: ModuleProps & { alone: boolean }): JSX.Element {
  const list = useId();
  const [open, setOpen] = useState(alone);
  return (
    <section className={styles.module}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={list}
          onClick={() => setOpen(!open)}
        >
          <ModuleName {...props} />
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h3>
      <Lessons {...props} id={list} hidden={!open} />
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

interface LayoutProps {
  course: Course;
  modules: readonly ModuleProps[];
}

const FoldingModules = ({ modules }: LayoutProps): ReactNode =>
  modules.map((each) => <Folding key={each.module.id} {...each} alone={modules.length === 1} />);

const AllLessons = ({ modules }: LayoutProps): ReactNode =>
  modules.map((each) => <Standing key={each.module.id} {...each} />);

function OneModule({ course, modules }: LayoutProps): ReactNode {
  const one = useOneModule(course);
  const shown = modules[one.at];
  return shown === undefined ? null : (
    <div ref={one.place}>
      <Standing {...shown} />
      <ModuleSteps {...one} modules={course.modules} />
    </div>
  );
}

const LAYOUTS = { modules: FoldingModules, one_module: OneModule, lessons: AllLessons } as const;

/** Everything in the course, laid out as its author chose. The button above goes on with the next lesson. */
export function Curriculum({ course }: { course: Course }): JSX.Element {
  const title = useId();
  const nextId = nextItemOf(course)?.id;
  const Layout = LAYOUTS[course.outlineLayout ?? 'modules'];
  const isClosed = course.access?.ended ?? false;
  const modules = course.modules.map((module, index) => ({
    ...{ module, nextId, isClosed },
    number: index + 1,
  }));
  return (
    <section className={styles.sheet} aria-labelledby={title}>
      <h2 id={title}>Curriculum</h2>
      <Layout course={course} modules={modules} />
    </section>
  );
}
