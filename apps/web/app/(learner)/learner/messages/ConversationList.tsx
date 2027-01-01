'use client';

import { Conversations, type Conversation } from '@open-lms/contracts';
import { useEffect, useState, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { LocalDate } from '../../_courses/LocalDate';
import { callLearnerApi } from '../../_client/learner-api';
import { conversationPath, LEARNER_HOME, NEW_MESSAGE_PATH } from '../../_ui/routes';
import inbox from '../notifications/inbox.module.css';
import { MessagePage } from './MessagePage';
import { MineSwitch } from './MineSwitch';
import styles from './messages.module.css';
import { nameOf, NEW, TITLE } from './words';

const lastWords = ({ text, mine }: Conversation): string =>
  text === null ? 'Message deleted' : `${mine ? 'You: ' : ''}${text}`;

function Row({ item }: { item: Conversation }): JSX.Element {
  return (
    <li>
      <ShellLink className={styles.row} href={conversationPath(item.id)}>
        <strong>
          {nameOf(item.person)}
          {item.unread ? (
            <>
              <span className={inbox.dot} aria-hidden />
              <VisuallyHidden>Unread</VisuallyHidden>
            </>
          ) : null}
        </strong>
        <span className={styles.text}>{lastWords(item)}</span>
        <LocalDate iso={item.at} short />
      </ShellLink>
    </li>
  );
}

function useMore(first: Conversations) {
  const [page, setPage] = useState(first);
  const [state, setState] = useState<'rest' | 'reading' | 'failed'>('rest');
  useEffect(() => setPage(first), [first]);
  async function more(cursor: string): Promise<void> {
    setState('reading');
    const path = `/me/messages?cursor=${encodeURIComponent(cursor)}`;
    const result = await callLearnerApi({ method: 'GET', path, shape: Conversations });
    setState(result.ok ? 'rest' : 'failed');
    if (result.ok) {
      const { items, nextCursor } = result.data;
      const added = new Set(items.map(({ id }) => id));
      const kept = page.items.filter(({ id }) => !added.has(id));
      setPage({ ...page, items: [...kept, ...items], nextCursor });
    }
  }
  return { page, state, more };
}

export function ConversationList({ first }: { first: Conversations }): JSX.Element {
  const { page, state, more } = useMore(first);
  const { items, nextCursor, off } = page;
  const write = off ? null : (
    <ShellLink className={styles.link} href={NEW_MESSAGE_PATH}>
      {NEW}
    </ShellLink>
  );
  return (
    <MessagePage title={TITLE} back={{ href: LEARNER_HOME, label: 'Back to Home' }} actions={write}>
      {items.length > 0 ? (
        <ul className={styles.rows}>
          {items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <p className={styles.soft}>No messages yet</p>
      )}
      {state === 'failed' ? <p role="alert">We could not load more. Try again.</p> : null}
      {nextCursor === null ? null : (
        <button
          className={inbox.more}
          aria-disabled={state === 'reading'}
          onClick={() => void (state === 'reading' ? null : more(nextCursor))}
        >
          Show more
        </button>
      )}
      <MineSwitch off={off} />
    </MessagePage>
  );
}
