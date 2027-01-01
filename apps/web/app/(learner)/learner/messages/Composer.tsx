'use client';

import { MAX_MESSAGE, type SentMessage } from '@open-lms/contracts';
import { Button, TextArea } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { newId } from '../../../_ui/new-id';
import { send, type SendAnswer } from './actions';
import styles from './messages.module.css';
import { LIMIT, WHO_READS } from './words';

const WHY = {
  unreachable: 'You can’t write to this person right now.',
  limit: LIMIT,
  failed: 'We could not tell if this was sent. Try again: it is never sent twice.',
};
const TOO_LONG = `Up to ${MAX_MESSAGE.toLocaleString('en-US')} characters.`;
const LOST = { ok: false, why: 'failed' } as const;

interface ComposerProps {
  personId: string;
  sent: (message: SentMessage) => void;
}

function useSending({ personId, sent }: ComposerProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // One id for the same words, so another try after a lost answer adds nothing.
  const given = useRef<{ id: string; text: string } | null>(null);
  const write = (next: string) => {
    setText(next);
    setError(next.trim().length > MAX_MESSAGE ? TOO_LONG : null);
  };
  async function submit(): Promise<void> {
    const words = text.trim();
    if (busy || words === '' || words.length > MAX_MESSAGE) {
      return;
    }
    if (given.current?.text !== words) {
      given.current = { id: newId(), text: words };
    }
    setBusy(true);
    const body = { id: given.current.id, personId, text: words };
    const answer = await send(body).catch((): SendAnswer => LOST);
    setBusy(false);
    if (!answer.ok) {
      setError(WHY[answer.why]);
      return;
    }
    given.current = null;
    write('');
    sent(answer.message);
  }
  return { text, error, busy, write, submit };
}

export function Composer(props: ComposerProps): JSX.Element {
  const { text, error, busy, write, submit } = useSending(props);
  return (
    <form
      className={styles.write}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <TextArea
        label="Message"
        placeholder="Write a message"
        rows={2}
        resize="none"
        value={text}
        readOnly={busy}
        error={error}
        hint={WHO_READS}
        onChange={(event) => write(event.target.value)}
      />
      <Button type="submit" loading={busy} disabled={text.trim() === ''}>
        Send
      </Button>
    </form>
  );
}
