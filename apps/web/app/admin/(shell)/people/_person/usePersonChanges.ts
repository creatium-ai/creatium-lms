'use client';

import type { Person } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { changePersonAction } from '../_actions/actions';
import type { ChangeResult } from '../_actions/change';
import { changedBehindYou } from './behind-you';
import type { PersonAction, Reason } from './rules';

export type SentResult = ChangeResult;

export interface Outcome {
  action: PersonAction;
  result: SentResult;
}

export interface PersonChanges {
  /** The change on its way; while set, nothing else on the page can be changed. */
  pending: PersonAction | null;
  /** How the last change ended, until the next one starts. */
  outcome: Outcome | null;
  /** The person turned out to differ from what the page showed, beyond the viewer's own change. */
  stale: boolean;
  run: (action: PersonAction) => Promise<SentResult | null>;
  /** Forgets how the last change ended, once the page is asked to show the person afresh. */
  clear: () => void;
}

// The form says these beside what was typed.
const TOLD: ReadonlySet<Reason> = new Set([
  'email_moved',
  'name_moved',
  'own_moved',
  'own_field_gone',
  'admin_review_needed',
]);

function isStale(shown: Person, action: PersonAction, result: SentResult): boolean {
  if (result.kind === 'done') {
    return changedBehindYou(shown, action, result.person);
  }
  return result.kind === 'refused' && !TOLD.has(result.reason) && result.person !== null
    ? changedBehindYou(shown, null, result.person)
    : false;
}

async function send(id: string, action: PersonAction): Promise<SentResult> {
  try {
    return await changePersonAction(id, action);
  } catch {
    // The request may have arrived and been carried out: only its answer is known to be lost.
    return { kind: 'unreachable' };
  }
}

/**
 * Sends one change at a time for one person and keeps how it ended. `onStart` runs as each one goes
 * out, for what the page says that the change can make untrue.
 */
export function usePersonChanges(person: Person, onStart?: () => void): PersonChanges {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const busy = useRef(false);
  const [pending, setPending] = useState<PersonAction | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [stale, setStale] = useState(false);
  const run = useCallback(
    async (action: PersonAction): Promise<SentResult | null> => {
      // A second click lands before the first render that disables the control.
      if (busy.current) {
        return null;
      }
      busy.current = true;
      setPending(action);
      setOutcome(null);
      onStart?.();
      const result = await send(person.id, action);
      busy.current = false;
      setPending(null);
      setOutcome({ action, result });
      setStale(isStale(person, action, result));
      if (
        result.kind === 'signed_out' ||
        (result.kind === 'refused' && result.reason === 'role_changed')
      ) {
        router.refresh();
      } else if (result.kind === 'unreachable') {
        leaveStale();
      }
      return result;
    },
    [person, router, onStart, leaveStale],
  );
  const clear = useCallback(() => setOutcome(null), []);
  return { pending, outcome, stale, run, clear };
}
