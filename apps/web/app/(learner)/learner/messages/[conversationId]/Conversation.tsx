'use client';

import type { ConversationMessages } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { MESSAGES_PATH } from '../../../_ui/routes';
import inbox from '../../notifications/inbox.module.css';
import { block } from '../actions';
import { Composer } from '../Composer';
import { MessagePage } from '../MessagePage';
import styles from '../messages.module.css';
import { nameOf, WHO_READS } from '../words';
import { MessageLine } from './MessageLine';
import { useChange, type Change } from './useChange';
import { useConversation } from './useConversation';

const BACK = { href: MESSAGES_PATH, label: 'Back to messages' };

/** Why there is no field to write in. It never says what the other one chose. */
function Closed({ blocked }: { blocked: boolean }): JSX.Element {
  return (
    <div>
      <p>
        {blocked
          ? 'You blocked this person. They can’t write to you.'
          : 'You can’t write to each other right now.'}
      </p>
      <p className={styles.soft}>{WHO_READS}</p>
    </div>
  );
}

interface BlockProps {
  id: string;
  blocked: boolean;
  change: Change;
}
function BlockButton({ id, blocked, change }: BlockProps): JSX.Element {
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={change.busy}
      onClick={() => void change.run(() => block(id, !blocked))}
    >
      {blocked ? 'Unblock' : 'Block'}
    </Button>
  );
}

interface ConversationProps {
  id: string;
  first: ConversationMessages;
}

/** One conversation, the newest message last, over the field to write in. */
export function Conversation({ id, first }: ConversationProps): JSX.Element {
  const { page, failed, look, older, add } = useConversation(id, first);
  const { person, items, nextCursor, canWrite, blocked } = page;
  const change = useChange(look);
  const end = useRef<HTMLDivElement>(null);
  const newest = items[0]?.id;
  // In newer browsers it answers with a promise, which React would take for the way to clean up.
  useEffect(() => {
    void end.current?.scrollIntoView({ block: 'end' });
  }, [newest]);
  const name = nameOf(person);
  return (
    <MessagePage
      title={name}
      back={BACK}
      actions={<BlockButton id={id} blocked={blocked} change={change} />}
    >
      <div className={styles.talk}>
        {nextCursor === null ? null : (
          <button className={inbox.more} onClick={() => void older(nextCursor)}>
            Show older
          </button>
        )}
        {failed ? <p role="alert">We could not load older messages. Try again.</p> : null}
        <div role="log" aria-label="Messages">
          <ol>
            {[...items].reverse().map((message) => (
              <MessageLine key={message.id} {...{ id, message, name, change }} />
            ))}
          </ol>
        </div>
        <p role="status" className={styles.soft}>
          {change.told}
        </p>
        {canWrite ? <Composer personId={person.id} sent={add} /> : <Closed blocked={blocked} />}
        <div ref={end} />
      </div>
    </MessagePage>
  );
}
