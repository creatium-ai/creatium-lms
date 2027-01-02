'use client';

import {
  createContext,
  useContext,
  useRef,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from 'react';
import { LinkedText } from '../../_ui/LinkedText';
import { beginning } from '../../_ui/text-parts';
import { LocalDate } from '../_courses/LocalDate';
import { AllNews } from './AllNews';
import type { LatestNews } from './latest';
import styles from './news.module.css';

const News = createContext<LatestNews | null>(null);

/** Around a course's own page. Without it, as on the page of one lesson, there is no news. */
export function NewsProvider(props: { news: LatestNews | null; children: ReactNode }): JSX.Element {
  return <News value={props.news}>{props.children}</News>;
}

const TITLE = 'Announcement';
/** About three lines. The rest is one press away, so the lessons stay in sight. */
const SHOWN = 240;

interface OpensAll {
  news: LatestNews;
  open: () => void;
  button: RefObject<HTMLButtonElement | null>;
}

function Card({ news, open, button }: OpensAll): JSX.Element {
  const { title, text, createdAt } = news.newest;
  const { parts, isWhole } = beginning(text, SHOWN);
  return (
    <section className={styles.card} aria-label={TITLE} data-news>
      <h2>{title}</h2>
      <p className={styles.text}>
        <LinkedText parts={parts} />
      </p>
      <div className={styles.foot}>
        <LocalDate iso={createdAt} short />
        {news.hasOlder || !isWhole ? (
          <button ref={button} type="button" onClick={open}>
            {news.hasOlder ? 'All announcements' : 'Read all'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** One line, for a look that keeps its course page bare. */
function Line({ news, open, button }: OpensAll): JSX.Element {
  return (
    <button ref={button} type="button" className={styles.line} onClick={open}>
      {TITLE}: <span>{news.newest.title}</span>
    </button>
  );
}

/** The newest announcement of the course this page is about, with a way to all of them. */
export function CourseNews({ line = false }: { line?: boolean }): JSX.Element | null {
  const news = useContext(News);
  const button = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState({ open: false, visit: 0 });
  if (news === null) {
    return null;
  }
  const Shown = line ? Line : Card;
  const open = () => setDialog({ open: true, visit: dialog.visit + 1 });
  return (
    <>
      <Shown news={news} open={open} button={button} />
      <AllNews
        courseId={news.courseId}
        {...dialog}
        close={() => setDialog({ ...dialog, open: false })}
        returnFocus={button}
      />
    </>
  );
}
