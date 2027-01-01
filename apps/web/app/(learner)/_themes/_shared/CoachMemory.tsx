'use client';

import type { CoachMemory as Memory } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { deleteCoachMemory, switchCoachMemory } from '../../_client/coach-memory';
import type { ClientResult } from '../../_client/learner-api';
import styles from './calendar-link.module.css';
import { Press } from './Press';
import { useLook } from './look';

const COPY = {
  title: 'What coaches and roleplays remember',
  on: 'Coaches and roleplays can see your last five lessons with summaries and scores when available, your completed courses and their dates, and when and how often you practiced. Coaches also see your strengths, areas to work on and practice history. Session notes expire after 180 days. Admins cannot see them.',
  off: 'Coaches and roleplays no longer receive your session history through memory.',
  unavailable:
    'Memory is disabled. You can still delete saved session notes before they expire after 180 days.',
  turnOn: 'Turn on',
  turnOff: 'Turn off',
  forget: 'Delete notes',
  turnedOff: 'Turned off. Session notes deleted.',
  turnedOn: 'Turned on.',
  forgotten: 'Deleted your session notes. Your completed courses stay.',
  failed: 'That did not work. Try again in a moment.',
} as const;

const QUESTIONS = {
  turnOff: {
    title: 'Turn off coach memory?',
    message: 'This deletes your session notes. Your scores and completed courses stay.',
  },
  forget: {
    title: 'Delete your session notes?',
    message: 'Your lesson scores and completed courses stay. You cannot undo this.',
  },
} as const;
type Question = keyof typeof QUESTIONS;
type Ask = (question: Question) => void;

function useMemory(current: Memory) {
  const [memory, setMemory] = useState(current);
  const [busy, setBusy] = useState(false);
  const [news, setNews] = useState<{ done?: string; failed?: string }>({});
  const run = async (send: () => Promise<ClientResult<Memory>>, done: string): Promise<void> => {
    setBusy(true);
    setNews({});
    const result = await send();
    setBusy(false);
    if (result.ok) {
      setMemory(result.data);
    }
    setNews(result.ok ? { done } : { failed: COPY.failed });
  };
  return {
    ...memory,
    busy,
    news,
    turnOn: () => run(() => switchCoachMemory(true), COPY.turnedOn),
    turnOff: () => run(() => switchCoachMemory(false), COPY.turnedOff),
    forget: () => run(deleteCoachMemory, COPY.forgotten),
  };
}

function Buttons({ memory, onAsk }: { memory: ReturnType<typeof useMemory>; onAsk: Ask }) {
  const { available, isOn, hasNotes, busy, turnOn } = memory;
  const canDelete = available ? isOn : hasNotes;
  return (
    <div className={styles.actions}>
      {available ? (
        <Press
          label={isOn ? COPY.turnOff : COPY.turnOn}
          busy={busy}
          onPress={isOn ? () => onAsk('turnOff') : () => void turnOn()}
        />
      ) : null}
      {canDelete ? <Press label={COPY.forget} busy={busy} onPress={() => onAsk('forget')} /> : null}
    </div>
  );
}

function description({ available, isOn, hasNotes }: Memory): string {
  if (!available) {
    return hasNotes ? COPY.unavailable : COPY.off;
  }
  return isOn ? COPY.on : COPY.off;
}

/** Keeps the question after it closes, so its words do not change while it fades out. */
function useQuestion() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState<Question>('forget');
  const ask: Ask = (next) => {
    setQuestion(next);
    setOpen(true);
  };
  return { open, question, ask, close: () => setOpen(false) };
}

/** Lets a learner turn off memory or delete saved notes. */
export function CoachMemory({ current }: { current: Memory }): JSX.Element {
  const { myLms: card } = useLook();
  const memory = useMemory(current);
  const { open, question, ask, close } = useQuestion();
  const answer = async (): Promise<void> => {
    await memory[question]();
    close();
  };
  return (
    <section className={card.panel} aria-label={COPY.title}>
      <div className={card.head}>
        <h2>{COPY.title}</h2>
      </div>
      <div className={styles.about}>
        <p>{description(memory)}</p>
        <p role="status" className={styles.said}>
          {memory.news.done}
        </p>
        <p role="alert" className={styles.said}>
          {memory.news.failed}
        </p>
      </div>
      <Buttons memory={memory} onAsk={ask} />
      <ConfirmDialog
        open={open}
        tone="danger"
        title={QUESTIONS[question].title}
        message={QUESTIONS[question].message}
        confirmLabel={question === 'turnOff' ? COPY.turnOff : COPY.forget}
        loading={memory.busy}
        onConfirm={() => void answer()}
        onClose={close}
      />
    </section>
  );
}
