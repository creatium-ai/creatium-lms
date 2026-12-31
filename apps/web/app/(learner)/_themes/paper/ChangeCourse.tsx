import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type RefObject,
} from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import type { CourseCard } from '../../_home/model';
import { MY_COURSES_PATH } from '../../_ui/routes';
import styles from './change-course.module.css';
import { Cover } from './Cover';
import { courseWords } from './home-words';
import { placeList } from './list-room';

interface ChangeCourseProps {
  courses: readonly CourseCard[];
  /** There are more courses than these. */
  hasMore: boolean;
  activeId: string;
  onPick: (courseId: string) => void;
}

/** Closes on Escape, with the focus back on the arrow, and on a press or a move to anything else. */
function useClosing(root: RefObject<HTMLElement | null>, isOpen: boolean, close: () => void): void {
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const onAway = ({ target }: Event): void => {
      if (target instanceof Node && !root.current?.contains(target)) {
        close();
      }
    };
    const onKey = ({ key }: KeyboardEvent): void => {
      if (key === 'Escape') {
        close();
        root.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('click', onAway);
    document.addEventListener('focusin', onAway);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onAway);
      document.removeEventListener('focusin', onAway);
      document.removeEventListener('keydown', onKey);
    };
  }, [root, isOpen, close]);
}

/** Placed before it is painted, so it never jumps, and again when the window changes. */
function usePlace(isOpen: boolean): RefObject<HTMLDivElement | null> {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const place = (): void => {
      if (list.current !== null) {
        placeList(list.current);
      }
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [isOpen]);
  return list;
}

function Choice(props: { course: CourseCard; isActive: boolean; onPick: () => void }): JSX.Element {
  const { course, isActive, onPick } = props;
  return (
    <li>
      <ShellLink
        href={course.href}
        scroll={false}
        aria-current={isActive || undefined}
        onClick={onPick}
      >
        <Cover title={course.title} picture={course.cover} />
        <span>
          <b>{course.title}</b>
          <small>{courseWords(course)}</small>
        </span>
        {isActive ? (
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5.5 12.5 4.2 4.2 8.8-9.4" />
          </svg>
        ) : null}
      </ShellLink>
    </li>
  );
}

function Choices(props: ChangeCourseProps): JSX.Element {
  const { courses, hasMore, activeId, onPick } = props;
  return (
    <>
      <h3>Change course</h3>
      <ul>
        {courses.map((course) => (
          <Choice
            key={course.id}
            course={course}
            isActive={course.id === activeId}
            onPick={() => onPick(course.id)}
          />
        ))}
      </ul>
      {hasMore ? <ShellLink href={MY_COURSES_PATH}>See all my courses</ShellLink> : null}
    </>
  );
}

/** The small arrow beside the name. Each choice is a link, and is kept as the active course. */
export function ChangeCourse({
  courses,
  hasMore,
  activeId,
  onPick,
}: ChangeCourseProps): JSX.Element | null {
  const root = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);
  const id = useId();
  const list = usePlace(isOpen);
  useClosing(root, isOpen, close);
  const pick = (courseId: string): void => {
    close();
    onPick(courseId);
  };
  if (!hasMore && courses.every((course) => course.id === activeId)) {
    return null;
  }
  return (
    <div ref={root} className={styles.change}>
      <button
        type="button"
        aria-label="Change course"
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setIsOpen(!isOpen)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m7 10 5 5 5-5" />
        </svg>
      </button>
      {isOpen ? <div className={styles.scrim} aria-hidden="true" onClick={close} /> : null}
      <div ref={list} id={id} className={styles.menu} hidden={!isOpen}>
        {isOpen ? <Choices {...{ courses, hasMore, activeId }} onPick={pick} /> : null}
      </div>
    </div>
  );
}
