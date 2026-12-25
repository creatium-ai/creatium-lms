'use client';

import type { CoachMemory as Memory } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { deleteCoachMemory, switchCoachMemory, type ClientResult } from '../../_client/learner-api';
import { useLook } from './look';

const COPY = {
  title: 'What your coaches remember',
  on: 'Your coaches know how your earlier sessions went. Your admin cannot see this.',
  off: 'Your coaches start fresh each time.',
  turnOn: 'Turn on',
  turnOff: 'Turn off',
  forget: 'Delete it',
  turnedOff: 'Turned off, and what they knew is deleted.',
  turnedOn: 'Turned on.',
  forgotten: 'Deleted. Your coaches remember from your next session on.',
  failed: 'That did not work. Try again in a moment.',
} as const;

const QUESTIONS = {
  turnOff: {
    title: 'Turn off coach memory?',
    message: 'What your coaches know about your earlier sessions is deleted for good.',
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
  const { settings: styles, ui } = useLook();
  const { isOn, busy, turnOn } = memory;
  const press = (action: () => void) => () => (busy ? undefined : action());
  return (
    <span className={styles.actions}>
      {/* One button that changes its words, so focus stays on it. */}
      <button
        type="button"
        className={`${ui.button} ${styles.action}`}
        aria-disabled={busy}
        onClick={press(isOn ? () => onAsk('turnOff') : () => void turnOn())}
      >
        {isOn ? COPY.turnOff : COPY.turnOn}
      </button>
      {isOn ? (
        <button
          type="button"
          className={`${ui.button} ${styles.quiet} ${styles.action}`}
          aria-disabled={busy}
          onClick={press(() => onAsk('forget'))}
        >
          {COPY.forget}
        </button>
      ) : null}
    </span>
  );
}

/** Lets a person turn off, or delete, what their coaches know of earlier sessions. */
export function CoachMemory({ current }: { current: Memory }): JSX.Element {
  const { settings: styles } = useLook();
  const memory = useMemory(current);
  const [asked, setAsked] = useState<Question | null>(null);
  const answer = async (question: Question): Promise<void> => {
    await memory[question]();
    setAsked(null);
  };
  return (
    <section className={styles.memory} aria-label={COPY.title}>
      <div>
        <h2>{COPY.title}</h2>
        <p>{memory.isOn ? COPY.on : COPY.off}</p>
        <p role="status" className={styles.note}>
          {memory.news.done}
        </p>
        <p role="alert" className={styles.note}>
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
