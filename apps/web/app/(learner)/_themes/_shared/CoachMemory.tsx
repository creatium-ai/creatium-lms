'use client';

import type { CoachMemory as Memory } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { deleteCoachMemory, switchCoachMemory, type ClientResult } from '../../_client/learner-api';
import styles from './calendar-link.module.css';
import { Press } from './Press';
import { useLook } from './look';

const COPY = {
  title: 'What your coaches remember',
  on: 'Coaches and roleplays know your last five lessons and scores. Coaches can use notes from the past 180 days. Your admin cannot see these notes.',
  off: 'Your coaches start fresh each time.',
  turnOn: 'Turn on',
  turnOff: 'Turn off',
  forget: 'Delete it',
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
    title: 'Delete what your coaches remember?',
    message: 'This cannot be undone. Your scores stay.',
  },
} as const;
type Question = keyof typeof QUESTIONS;
type Ask = (question: Question) => void;

function useMemory(current: Memory) {
  const [isOn, setIsOn] = useState(current.isOn);
  const [busy, setBusy] = useState(false);
  const [news, setNews] = useState<{ done?: string; failed?: string }>({});
  const run = async (send: () => Promise<ClientResult<Memory>>, done: string): Promise<void> => {
    setBusy(true);
    setNews({});
    const result = await send();
    setBusy(false);
    if (result.ok) {
      setIsOn(result.data.isOn);
    }
    setNews(result.ok ? { done } : { failed: COPY.failed });
  };
  return {
    isOn,
    busy,
    news,
    turnOn: () => run(() => switchCoachMemory(true), COPY.turnedOn),
    turnOff: () => run(() => switchCoachMemory(false), COPY.turnedOff),
    forget: () => run(deleteCoachMemory, COPY.forgotten),
  };
}

function Buttons({ memory, onAsk }: { memory: ReturnType<typeof useMemory>; onAsk: Ask }) {
  const { isOn, busy, turnOn } = memory;
  return (
    <div className={styles.actions}>
      <Press
        label={isOn ? COPY.turnOff : COPY.turnOn}
        busy={busy}
        onPress={isOn ? () => onAsk('turnOff') : () => void turnOn()}
      />
      {isOn ? <Press label={COPY.forget} busy={busy} onPress={() => onAsk('forget')} /> : null}
    </div>
  );
}

/** Lets a person turn off, or delete, what their coaches know of earlier sessions. */
export function CoachMemory({ current }: { current: Memory }): JSX.Element {
  const { myLms: card } = useLook();
  const memory = useMemory(current);
  const [asked, setAsked] = useState<Question | null>(null);
  const answer = async (question: Question): Promise<void> => {
    await memory[question]();
    setAsked(null);
  };
  return (
    <section className={card.panel} aria-label={COPY.title}>
      <div className={card.head}>
        <h2>{COPY.title}</h2>
      </div>
      <div className={styles.about}>
        <p>{memory.isOn ? COPY.on : COPY.off}</p>
        <p role="status" className={styles.said}>
          {memory.news.done}
        </p>
        <p role="alert" className={styles.said}>
          {memory.news.failed}
        </p>
      </div>
      <Buttons memory={memory} onAsk={setAsked} />
      <ConfirmDialog
        open={asked !== null}
        tone="danger"
        title={QUESTIONS[asked ?? 'forget'].title}
        message={QUESTIONS[asked ?? 'forget'].message}
        confirmLabel={asked === 'turnOff' ? COPY.turnOff : COPY.forget}
        loading={memory.busy}
        onConfirm={() => (asked === null ? undefined : void answer(asked))}
        onClose={() => setAsked(null)}
      />
    </section>
  );
}
