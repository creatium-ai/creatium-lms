'use client';

import type { LearnerNotification } from '@open-lms/contracts';
import { ChevronLeftIcon } from '@open-lms/maker-ui';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { LEARNER_HOME } from '../../_ui/routes';
import { leadsTo, useInbox, type InboxPage } from './useInbox';
import styles from './inbox.module.css';

const minute = 60000;
export function whenText(at: string, now: Date) {
  const time = new Date(at);
  if (now.getTime() - time.getTime() < minute) {
    return 'Now';
  }
  if (time.toDateString() === now.toDateString()) {
    return 'Today';
  }
  return time.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: time.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, minute);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type Actions = ReturnType<typeof useInbox>;

interface RowProps {
  item: LearnerNotification;
  actions: Actions;
  now: Date | null;
}
function Row({ item, actions, now }: RowProps) {
  const place = leadsTo(item);
  const inactive = item.opened && !place;
  const words = (
    <>
      <span className={styles.title}>
        {item.title}
        {!item.opened && (
          <>
            <span className={styles.dot} aria-hidden />
            <VisuallyHidden>Unread</VisuallyHidden>
          </>
        )}
      </span>
      <span className={styles.message}>{item.message}</span>
      <time dateTime={item.when}>{now ? whenText(item.when, now) : item.when.slice(0, 10)}</time>
      {place && <span className={styles.open}>{place.label}</span>}
    </>
  );
  return (
    <li>
      <button
        className={styles.card}
        autoFocus={item.id === actions.firstAdded}
        aria-disabled={inactive || actions.pending}
        onClick={() => {
          if (!inactive) {
            void actions.mark(item);
          }
        }}
      >
        {words}
      </button>
    </li>
  );
}

function Tools({ actions }: { actions: Actions }) {
  const title = useRef<HTMLHeadingElement>(null);
  function all(button: HTMLButtonElement) {
    void actions.mark(undefined, () => {
      if (document.activeElement === button) {
        title.current?.focus();
      }
    });
  }
  return (
    <>
      <div className={styles.tools}>
        <ShellLink className={styles.back} href={LEARNER_HOME} aria-label="Back to Home">
          <ChevronLeftIcon size={20} />
        </ShellLink>
        {actions.any && (
          <button aria-disabled={actions.pending} onClick={(event) => all(event.currentTarget)}>
            Mark all as read
          </button>
        )}
      </div>
      <h1 ref={title} tabIndex={-1}>
        Notifications
      </h1>
    </>
  );
}

function Paging({ actions, cursor }: { actions: Actions; cursor: string }) {
  const { status, pending, more } = actions;
  const retry = useRef<HTMLButtonElement>(null);
  const failure = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const button = retry.current;
    const alert = failure.current;
    // Scrolling up to read earlier messages can leave Show more focused.
    if (
      alert &&
      button &&
      document.activeElement === button &&
      alert.getBoundingClientRect().top < window.innerHeight
    ) {
      button.scrollIntoView({ block: 'nearest' });
    }
  }, [status.error]);
  return (
    <>
      {status.error === 'more' && (
        <p ref={failure} role="alert">
          Could not load more notifications. Try again.
        </p>
      )}
      <button
        ref={retry}
        className={styles.more}
        aria-disabled={pending}
        onClick={(event) => void more(cursor, event.currentTarget)}
      >
        Show more
      </button>
    </>
  );
}

interface InboxProps {
  first: InboxPage;
  /** What waits for an answer, above the messages. */
  children?: ReactNode;
}

export function Inbox({ first, children }: InboxProps) {
  const actions = useInbox(first);
  const now = useClock();
  const { page, status, pending } = actions;
  const { items, nextCursor } = page;
  return (
    <div className={styles.inbox}>
      <Tools actions={actions} />
      <VisuallyHidden role="status">
        {pending ? 'Updating notifications' : status.message}
      </VisuallyHidden>
      {status.error === 'mark' && <p role="alert">Could not mark as read. Try again.</p>}
      {children}
      {items.length === 0 ? (
        <p className={styles.card}>Nothing new</p>
      ) : (
        <ul>
          {items.map((item) => (
            <Row key={item.id} item={item} actions={actions} now={now} />
          ))}
        </ul>
      )}
      {nextCursor && <Paging actions={actions} cursor={nextCursor} />}
    </div>
  );
}
