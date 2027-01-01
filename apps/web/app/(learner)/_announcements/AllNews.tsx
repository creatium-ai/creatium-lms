'use client';

import type { LearnerAnnouncement } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { LinkedText } from '../../_ui/LinkedText';
import { textParts } from '../../_ui/text-parts';
import { LocalDate } from '../_courses/LocalDate';
import { useNews } from './use-news';
import styles from './news.module.css';

/** Let the dialog's Tab cycle continue from this spot without adding a lasting stop. */
function focusOnce(node: HTMLElement | null) {
  if (node) {
    node.tabIndex = 0;
    node.addEventListener('blur', () => node.removeAttribute('tabindex'), { once: true });
    node.focus();
  }
}

function One({ item, target }: { item: LearnerAnnouncement; target: boolean }): JSX.Element {
  return (
    <li>
      <h3 ref={target ? focusOnce : undefined}>{item.title}</h3>
      <LocalDate iso={item.createdAt} short />
      <p className={styles.text}>
        <LinkedText parts={textParts(item.text)} />
      </p>
    </li>
  );
}

function List({ courseId }: { courseId: string }): JSX.Element {
  const { items, next, state, more, focusAt } = useNews(courseId);
  const isEmpty = state === 'read' && items.length === 0;
  const showButton = state === 'failed' || state === 'reading' || next !== null;
  return (
    <div className={styles.all}>
      <ul>
        {items.map((item, index) => (
          <One key={item.id} item={item} target={focusAt === index} />
        ))}
      </ul>
      <p role="status">{state === 'opening' ? 'Loading…' : null}</p>
      {isEmpty ? (
        <p ref={focusAt === -1 ? focusOnce : undefined}>There are no announcements now.</p>
      ) : null}
      {state === 'failed' ? <p role="alert">We could not load the announcements.</p> : null}
      {showButton ? (
        <Button
          variant="secondary"
          loading={state === 'reading'}
          busyLabel="Loading…"
          onClick={(event) => void more(event.currentTarget)}
        >
          {state === 'failed' ? 'Try again' : 'Show more'}
        </Button>
      ) : null}
    </div>
  );
}

interface AllNewsProps {
  courseId: string;
  visit: number;
  open: boolean;
  close: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Every announcement of the course, newest first. Read anew each time it opens. */
export function AllNews({ courseId, visit, open, close, returnFocus }: AllNewsProps): JSX.Element {
  return (
    <Dialog open={open} onClose={close} title="Announcements" size="form" returnFocus={returnFocus}>
      {/* The dialog can reopen during its exit animation, while the old list is still mounted. */}
      <List key={`${courseId}:${visit}`} courseId={courseId} />
    </Dialog>
  );
}
