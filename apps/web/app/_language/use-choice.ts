'use client';

import type { AppLanguage } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange } from '../_update/old-page';

/** Null: the language of the company. */
export type Choice = AppLanguage | null;

export interface ChoiceWays {
  /** What is saved afterwards. `unsure` when no clear answer came, so it may be saved. */
  save: (choice: Choice) => Promise<{ choice: Choice } | 'failed' | 'unsure'>;
  /** What is saved now, or null when that cannot be read. */
  read: () => Promise<{ choice: Choice } | null>;
}

export type Said = 'saving' | 'saved' | 'failed' | 'unsure' | null;

interface Outcome {
  choice: Choice;
  said: Exclude<Said, 'saving' | null>;
}

async function outcomeOf(ways: ChoiceWays, before: Choice, asked: Choice): Promise<Outcome> {
  // A call that never left throws; it is as unknown as one that got no answer.
  const result = await ways.save(asked).catch(() => 'unsure' as const);
  if (result === 'failed') {
    return { choice: before, said: 'failed' };
  }
  if (result !== 'unsure') {
    return { choice: result.choice, said: 'saved' };
  }
  const now = await ways.read().catch(() => null);
  if (now === null) {
    return { choice: asked, said: 'unsure' };
  }
  return { choice: now.choice, said: now.choice === asked ? 'saved' : 'failed' };
}

/** A choice that saves at once. While that is on its way it shows what was asked for. */
export function useChoice(saved: Choice, ways: ChoiceWays) {
  const router = useRouter();
  const [choice, setChoice] = useState(saved);
  const [said, setSaid] = useState<Said>(null);
  const sending = useRef(false);

  const choose = async (asked: Choice): Promise<void> => {
    if (sending.current || asked === choice) {
      return;
    }
    sending.current = true;
    setChoice(asked);
    setSaid('saving');
    const outcome = await outcomeOf(ways, choice, asked);
    sending.current = false;
    setChoice(outcome.choice);
    setSaid(outcome.said);
    if (outcome.said === 'saved') {
      // Every page is in it, also those the browser keeps.
      refreshAfterChange(router);
    }
  };
  return { choice, said, choose };
}
