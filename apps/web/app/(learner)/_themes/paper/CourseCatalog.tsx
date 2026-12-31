'use client';

import type { Course } from '@open-lms/contracts';
import { useEffect, useRef, useState, type JSX } from 'react';
import { photoNamed } from '../../../admin/(shell)/courses/_cover/picture';
import { LearnerMessage, type LearnerMessageProps } from '../../_ui/LearnerMessage';
import { coursePath } from '../../_ui/routes';
import { Cover } from './Cover';
import styles from './catalog.module.css';

type Offer = Pick<Course, 'id' | 'title' | 'category' | 'description'> & {
  coverPhoto: string | null;
};
type Result = 'joined' | 'already_enrolled' | 'unavailable';
const WORKING = 'working';
const RETRY = 'retry';
const STATUS = 'status';
type State = Result | typeof WORKING | typeof RETRY;
type Enroll = (courseId: string) => Promise<Result | LearnerMessageProps>;

interface CatalogProps {
  courses: readonly Offer[];
  enroll: Enroll;
}

function useEnrollment(enroll: Enroll) {
  const pending = useRef(new Set<string>());
  const [problem, setProblem] = useState<LearnerMessageProps>();
  const [states, setStates] = useState<Record<string, State>>({});
  async function join(id: string) {
    if (pending.current.has(id)) {
      return;
    }
    const mark = (value: State) => setStates((current) => ({ ...current, [id]: value }));
    pending.current.add(id);
    mark(WORKING);
    try {
      const result = await enroll(id);
      if (typeof result === 'string') {
        mark(result);
      } else {
        setProblem(result);
      }
    } catch {
      mark(RETRY);
    } finally {
      pending.current.delete(id);
    }
  }
  return { states, join, problem };
}

interface CardProps {
  course: Offer;
  state: State | undefined;
  join: (id: string) => Promise<void>;
}

function useResultFocus(state: CardProps['state']) {
  const link = useRef<HTMLAnchorElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const previous = useRef(state);
  useEffect(() => {
    // Filtering can mount the card again while the learner is typing.
    if (previous.current !== state && document.activeElement === document.body) {
      // A button that was disabled while waiting has lost the focus too.
      (link.current ?? message.current ?? button.current)?.focus();
    }
    previous.current = state;
  }, [state]);
  return { link, message, button };
}

function Action({ course, state, join }: CardProps): JSX.Element {
  const { link, message, button } = useResultFocus(state);
  if (state === 'unavailable') {
    return (
      <p role={STATUS} ref={message} tabIndex={-1}>
        This course is no longer available.
      </p>
    );
  }
  if (state === 'joined' || state === 'already_enrolled') {
    return (
      <div className={styles.enrolled}>
        <span role={STATUS}>Enrolled</span>
        <a ref={link} href={coursePath(course.id)}>
          Open course
        </a>
      </div>
    );
  }
  return (
    <>
      {state === RETRY ? <p role="alert">Couldn’t enroll you. Try again.</p> : null}
      <button
        ref={button}
        type="button"
        disabled={state === WORKING}
        aria-label={`Enroll in ${course.title}`}
        onClick={() => void join(course.id)}
      >
        {state === WORKING ? 'Enrolling…' : 'Enroll'}
      </button>
    </>
  );
}

function Card(props: CardProps): JSX.Element {
  const { title, category, description, coverPhoto } = props.course;
  return (
    <li className={styles.card}>
      <Cover title={title} picture={photoNamed(coverPhoto)?.src} />
      <div className={styles.text}>
        {category ? <p className={styles.category}>{category}</p> : null}
        <h2>{title}</h2>
        {description ? <p className={styles.summary}>{description}</p> : null}
        <div className={styles.action}>
          <Action {...props} />
        </div>
      </div>
    </li>
  );
}

function matches(course: Offer, query: string) {
  return [course.title, course.category, course.description].some((field) =>
    field?.toLowerCase().includes(query),
  );
}

function CatalogHeader({ query, setQuery }: { query: string; setQuery: (value: string) => void }) {
  return (
    <header>
      <div>
        <h1>Course catalog</h1>
        <p>Choose a course to add to My courses.</p>
      </div>
      <label className={styles.search}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10" cy="10" r="7" />
          <path d="M15 15l6 6" />
        </svg>
        <input
          type="search"
          aria-label="Search courses"
          placeholder="Search courses"
          value={query}
          onChange={({ target }) => setQuery(target.value)}
        />
      </label>
    </header>
  );
}

/** It takes the place of the button that was pressed. */
const focusOn = (message: HTMLElement | null) => message?.focus();

/** Only mount this for a signed-in learner with the company's current offers. */
export function CourseCatalog({ courses, enroll }: CatalogProps): JSX.Element | null {
  const [query, setQuery] = useState('');
  const { states, join, problem } = useEnrollment(enroll);
  if (problem) {
    return (
      <div role="alert" tabIndex={-1} ref={focusOn}>
        <LearnerMessage {...problem} onRetry={() => window.location.reload()} />
      </div>
    );
  }
  if (courses.length === 0) {
    return null;
  }
  const visible = courses.filter((course) => matches(course, query.trim().toLowerCase()));
  return (
    <section className={styles.catalog} aria-label="Course catalog">
      <CatalogHeader query={query} setQuery={setQuery} />
      {visible.length === 0 ? <p role={STATUS}>No matches. Try another search.</p> : null}
      <ul className={styles.grid}>
        {visible.map((course) => (
          <Card key={course.id} course={course} state={states[course.id]} join={join} />
        ))}
      </ul>
    </section>
  );
}
