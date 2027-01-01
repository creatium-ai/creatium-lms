'use client';

import type { Message } from '@open-lms/contracts';
import { ConfirmDialog, Menu } from '@open-lms/maker-ui';
import { useState, useSyncExternalStore, type JSX } from 'react';
import { LinkedText } from '../../../../_ui/LinkedText';
import { textParts } from '../../../../_ui/text-parts';
import { VisuallyHidden } from '../../../../admin/_ui/parts';
import { remove, report } from '../actions';
import styles from '../messages.module.css';
import type { Change } from './useChange';

const nothing = () => () => undefined;
const DELETE = {
  label: 'Delete',
  title: 'Delete this message?',
  message: 'It goes away for both of you. If it was reported, the copy for admins stays.',
  done: 'Message deleted.',
  act: remove,
};
const REPORT = {
  label: 'Report',
  title: 'Report this message?',
  message: 'Admins will see it with up to five messages before it. The other person is not told.',
  done: 'Reported. An admin will look at it.',
  act: report,
};

/** The day on the server, which does not know the reader's time zone, then the time too. */
function SentAt({ at }: { at: string }): JSX.Element {
  const live = useSyncExternalStore(
    nothing,
    () => true,
    () => false,
  );
  const words = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return <time dateTime={at}>{live ? words.format(new Date(at)) : at.slice(0, 10)}</time>;
}

interface LineProps {
  /** The conversation. */
  id: string;
  message: Message;
  name: string;
  change: Change;
}

/** My own message can be deleted. One of the other person can be reported. */
function Actions({ id, message, name, change }: LineProps): JSX.Element {
  const [asked, ask] = useState(false);
  const { label, title, message: words, done, act } = message.mine ? DELETE : REPORT;
  const confirm = async () => {
    await change.run(() => act({ id, messageId: message.id }), done);
    ask(false);
  };
  return (
    <>
      <Menu
        label={message.mine ? 'Actions for your message' : `Actions for a message from ${name}`}
        items={[{ id: label, label, danger: message.mine, onSelect: () => ask(true) }]}
      />
      <ConfirmDialog
        open={asked}
        tone={message.mine ? 'danger' : 'default'}
        title={title}
        message={words}
        confirmLabel={label}
        loading={change.busy}
        onConfirm={() => void confirm()}
        onClose={() => ask(false)}
      />
    </>
  );
}

export function MessageLine(props: LineProps): JSX.Element {
  const { message, name } = props;
  const { mine, text, at } = message;
  return (
    <li className={styles.message} data-mine={mine}>
      <p>
        <VisuallyHidden>{mine ? 'You: ' : `${name}: `}</VisuallyHidden>
        {text === null ? 'Message deleted' : <LinkedText parts={textParts(text)} />}
      </p>
      {text === null ? <span /> : <Actions {...props} />}
      <SentAt at={at} />
    </li>
  );
}
