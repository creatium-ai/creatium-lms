import type { FoundLesson, FoundPiece } from '@open-lms/contracts';
import { useEffect, useRef, type JSX, type ReactNode, type RefObject } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { keyOfLesson, type LessonsFound } from '../../_courses/use-found-lessons';
import { coursePath, itemPath } from '../../_ui/routes';
import { FoundElsewhere } from './FoundElsewhere';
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
  const failed = found.status === 'failed';
  const loading = found.status === 'loading';
  if (!failed && !loading && found.cursor === null) {
    return null;
  }
  return (
    <div className={courses.more}>
      {failed ? <p role="alert">Lessons could not be searched.</p> : null}
      <button type="button" className={ui.button} aria-busy={loading} ref={button} onClick={more}>
        {failed || found.cursor === null ? 'Try again' : 'Show more lessons'}
      </button>
    </div>
  );
}

const countOf = ({ items }: LessonsFound): string =>
  `${items.length} ${items.length === 1 ? 'lesson' : 'lessons'} found.`;

/** Under the courses with that name, show lessons with those words in them. */
export function FoundLessons({ found, search }: ResultsProps): JSX.Element {
  const { courses, ui } = useLook();
  const { list, button, more } = useResultFocus({ found, search });
  const hasLessons = found.items.length > 0;
  const searching = found.isSearching && !hasLessons;
  return (
    <>
      {/* Update the same live region with the count when the lessons arrive. */}
      {searching || hasLessons ? (
        <p role="status" className={searching ? ui.empty : styles.announcement}>
          {searching ? 'Searching lessons…' : <VisuallyHidden>{countOf(found)}</VisuallyHidden>}
        </p>
      ) : null}
      {hasLessons ? (
        <section className={courses.group} aria-labelledby={HEADING} aria-busy={found.isSearching}>
          <div className={courses.groupHead}>
            <h2 id={HEADING}>In lessons</h2>
          </div>
          <ul ref={list} className={styles.lessons}>
            {found.items.map((lesson) => (
              <Lesson key={keyOfLesson(lesson)} lesson={lesson} />
            ))}
          </ul>
        </section>
      ) : null}
      <More found={found} button={button} more={more} />
      <FoundElsewhere words={found.words} isSearching={found.isSearching} />
    </>
  );
}
