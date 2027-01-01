'use client';

import type { LearnerAnnouncement } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { LinkedText } from '../../_ui/LinkedText';
import { textParts } from '../../_ui/text-parts';
import { LocalDate } from '../_courses/LocalDate';
import { useNews } from './use-news';
import styles from './news.module.css';

function One({ item }: { item: LearnerAnnouncement }): JSX.Element {
  return (
    <li>
      <h3>{item.title}</h3>
      <LocalDate iso={item.createdAt} short />
      <p className={styles.text}>
        <LinkedText parts={textParts(item.text)} />
      </p>
    </li>
  );
}

function List({ courseId }: { courseId: string }): JSX.Element {
  const { items, next, state, more } = useNews(courseId);
  const isEmpty = state === 'read' && items.length === 0;
  return (
    <div className={styles.all}>
      <ul>
        {items.map((item) => (
          <One key={item.id} item={item} />
        ))}
      </ul>
      <p role="status">{state === 'reading' && items.length === 0 ? 'Loading…' : null}</p>
      {isEmpty ? <p>There are no announcements now.</p> : null}
      {state === 'failed' ? <p role="alert">We could not load the announcements.</p> : null}
      {state === 'failed' || next !== null ? (
        <Button
          variant="secondary"
          loading={state === 'reading'}
          busyLabel="Loading…"
          onClick={() => void more()}
        >
          {state === 'failed' ? 'Try again' : 'Show more'}
        </Button>
      ) : null}
    </div>
  );
}

interface AllNewsProps {
  courseId: string;
  open: boolean;
  close: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Every announcement of the course, newest first. Read anew each time it opens. */
export function AllNews({ courseId, open, close, returnFocus }: AllNewsProps): JSX.Element {
  return (
    <Dialog open={open} onClose={close} title="Announcements" size="form" returnFocus={returnFocus}>
      <List courseId={courseId} />
    </Dialog>
  );
}
