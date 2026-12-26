import type { FoundLesson, FoundPiece } from '@open-lms/contracts';
import { useEffect, useRef, type JSX, type ReactNode, type RefObject } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import type { LessonsFound } from '../../_courses/use-found-lessons';
import { coursePath, itemPath } from '../../_ui/routes';
import styles from './found-lessons.module.css';
import { useLook } from './look';

const HEADING = 'found-lessons';

const addressOf = ({ courseId, itemId }: FoundLesson): string =>
  itemId === null ? coursePath(courseId) : itemPath(courseId, itemId);

/** The words that were looked for, marked in the plain text around them. */
function marked({ text, marks }: FoundPiece): ReactNode[] {
  let from = 0;
  const parts = marks.flatMap(([start, end]) => {
    const before = text.slice(from, start);
    from = end;
    return [before, <mark key={start}>{text.slice(start, end)}</mark>];
  });
  return [...parts, text.slice(from)];
}

function Lesson({ lesson }: { lesson: FoundLesson }): JSX.Element {
  const { courses } = useLook();
  const { title, courseTitle, piece } = lesson;
  return (
    <li className={styles.lesson}>
      <h3>
        <ShellLink href={addressOf(lesson)}>{title}</ShellLink>
      </h3>
      {/* A course that was never divided has the name of its lesson. */}
      {courseTitle === title ? null : <p className={courses.status}>{courseTitle}</p>}
      {piece === null ? null : (
        <p className={`${courses.status} ${styles.piece}`}>
          <span>{marked(piece)}</span>
        </p>
      )}
    </li>
  );
}

interface ResultsProps {
  found: LessonsFound;
  search: RefObject<HTMLInputElement | null>;
}

/** Only move focus for a requested page, and only if the learner has not moved on. */
function useResultFocus({ found, search }: ResultsProps) {
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const requested = useRef(false);
  const more = () => {
    requested.current = true;
    found.more();
  };
  useEffect(() => {
    if (!requested.current || found.status === 'loading') {
      return;
    }
    requested.current = false;
    if (document.activeElement !== document.body && document.activeElement !== button.current) {
      return;
    }
    const added = list.current?.children[found.firstAdded]?.querySelector('a');
    (added ?? button.current ?? search.current)?.focus();
  }, [found, search]);
  return { list, button, more };
}

interface MoreProps {
  found: LessonsFound;
  button: RefObject<HTMLButtonElement | null>;
  more: () => void;
}

function More({ found, button, more }: MoreProps): JSX.Element | null {
  const { courses, ui } = useLook();
  if (found.status === 'failed') {
    return (
      <div className={courses.more} role="alert">
        <p>Lessons could not be searched.</p>
        <button type="button" className={ui.button} ref={button} onClick={more}>
          Try again
        </button>
      </div>
    );
  }
  return found.cursor === null ? null : (
    <div className={courses.more}>
      <button
        type="button"
        className={ui.button}
        aria-busy={found.status === 'loading'}
        ref={button}
        onClick={more}
      >
        Show more lessons
      </button>
    </div>
  );
}

const countOf = ({ items }: LessonsFound): string =>
  `${items.length} ${items.length === 1 ? 'lesson' : 'lessons'} found.`;

/** Under the courses with that name: the lessons with those words in them. Nothing while none. */
export function FoundLessons({ found, search }: ResultsProps): JSX.Element {
  const { courses } = useLook();
  const { list, button, more } = useResultFocus({ found, search });
  const hasLessons = found.items.length > 0;
  return (
    <>
      {/* Here before the lessons are: a screen reader only reads out what changes in it. */}
      {found.isSearching || hasLessons ? (
        <VisuallyHidden role="status">{hasLessons ? countOf(found) : ''}</VisuallyHidden>
      ) : null}
      {hasLessons ? (
        <section className={courses.group} aria-labelledby={HEADING} aria-busy={found.isSearching}>
          <div className={courses.groupHead}>
            <h2 id={HEADING}>In lessons</h2>
          </div>
          <ul ref={list} className={styles.lessons}>
            {found.items.map((lesson) => (
              <Lesson key={lesson.itemId ?? lesson.courseId} lesson={lesson} />
            ))}
          </ul>
        </section>
      ) : null}
      <More found={found} button={button} more={more} />
    </>
  );
}
