'use client';

import { useId, useState, type JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import {
  nextItemOf,
  type Course as CourseData,
  type CourseItem,
  type CourseModule,
} from '../../_learning/model';
import { CourseAbout } from './CourseAbout';
import styles from './course.module.css';
import ui from './ui.module.css';

const MOST_PILLS = 8;

interface ItemProps {
  item: CourseItem;
  number: number;
  isNext: boolean;
  opensAfter: string | null;
}

function actionOf({ item, isNext }: Pick<ItemProps, 'item' | 'isNext'>): string {
  if (item.started && !item.done) {
    return 'Continue';
  }
  return isNext ? 'Start' : 'Open';
}

function ItemState({ item, isNext, opensAfter }: Omit<ItemProps, 'number'>): JSX.Element {
  if (opensAfter !== null && !item.done) {
    return <span className={styles.later}>After {opensAfter}</span>;
  }
  const action = actionOf({ item, isNext });
  return (
    <>
      {item.done ? <span className={styles.done}>Done</span> : null}
      <ShellLink
        className={`${ui.button} ${ui.start}`}
        data-solid={isNext ? '' : undefined}
        href={item.href}
        aria-label={`${action} ${item.title}${item.done ? ' again' : ''}`}
      >
        {action}
      </ShellLink>
    </>
  );
}

function Item(props: ItemProps): JSX.Element {
  const { item, number } = props;
  return (
    <li className={`${ui.row} ${styles.item}`}>
      <span className={ui.number}>{number}</span>
      <span className={ui.text}>
        <b>{item.title}</b>
        <span>{item.kind}</span>
      </span>
      <ItemState {...props} />
    </li>
  );
}

interface ModuleProps {
  module: CourseModule;
  /** The number of its first item, counted over the whole course. */
  first: number;
  nextId: string | undefined;
  /** False while another module is picked. */
  isShown: boolean;
  startsOpen: boolean;
}

function Module({ module, first, nextId, isShown, startsOpen }: ModuleProps): JSX.Element {
  const list = useId();
  const [open, setOpen] = useState(startsOpen);
  const done = module.items.filter((item) => item.done).length;
  return (
    <section className={styles.module} data-open={open} data-picked={isShown}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={list}
          onClick={() => setOpen(!open)}
        >
          <span className={ui.text}>
            <b>{module.title}</b>
            <span>
              {module.opensAfter === null
                ? `${done} of ${module.items.length} done`
                : `Opens after ${module.opensAfter}`}
            </span>
          </span>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h2>
      <ul id={list} className={ui.rows} hidden={!open}>
        {module.items.map((item, index) => (
          <Item
            key={item.id}
            item={item}
            number={first + index}
            isNext={item.id === nextId}
            opensAfter={module.opensAfter}
          />
        ))}
      </ul>
    </section>
  );
}

interface FilterProps {
  modules: readonly CourseModule[];
  picked: string | null;
  onPick: (id: string | null) => void;
}

/** One module at a time, on a wide screen. Left out where it would not help. */
function Filter({ modules, picked, onPick }: FilterProps): JSX.Element | null {
  if (modules.length < 2 || modules.length > MOST_PILLS) {
    return null;
  }
  return (
    <div className={`${ui.pills} ${styles.filter}`} role="group" aria-label="Show">
      {[{ id: null, title: 'All' }, ...modules].map(({ id, title }) => (
        <button
          key={id ?? 'all'}
          type="button"
          className={ui.pill}
          aria-pressed={picked === id}
          onClick={() => onPick(id)}
        >
          <span>{title}</span>
        </button>
      ))}
    </div>
  );
}

/** Every module starts closed, but for the only one there is and one picked above the list. */
export function Course({ course }: { course: CourseData }): JSX.Element {
  const [picked, setPicked] = useState<string | null>(null);
  const nextId = nextItemOf(course)?.id;
  const firstOf = (index: number): number =>
    course.modules.slice(0, index).reduce((sum, { items }) => sum + items.length, 1);
  return (
    <div className={`${ui.pane} ${styles.course}`}>
      <header className={styles.head}>
        <h1 className={ui.title}>{course.title}</h1>
        <Filter modules={course.modules} picked={picked} onPick={setPicked} />
      </header>
      <CourseAbout course={course} />
      <div className={styles.modules}>
        {course.modules.map((module, index) => (
          <Module
            // Picking a module draws it anew, open. Going back to all closes it again.
            key={`${module.id} ${picked === module.id}`}
            module={module}
            first={firstOf(index)}
            nextId={nextId}
            isShown={picked === null || picked === module.id}
            startsOpen={picked === module.id || course.modules.length === 1}
          />
        ))}
      </div>
    </div>
  );
}
