'use client';

import type { Refused } from '../_state/change';
import { reasonText } from '../_copy';
import { useChanges, type Changes, type Said } from '../../sign-in/_screen/useChanges';

const problemOf = ({ reason, requestId }: Refused): Said => ({
  tone: 'problem',
  text: reasonText(reason, requestId),
  unsure: reason === 'unreachable',
});

export interface WebhookChanges extends Changes {
  /** Sends a change and says how it ended. Gives its result, unless it was refused. */
  send: <R extends { kind: string }>(call: () => Promise<R | Refused>) => Promise<R | null>;
}

const isRefused = (result: { kind: string }): result is Refused => result.kind === 'refused';

/** The changes of this page, one at a time, in the words of this page. */
export function useWebhookChanges(): WebhookChanges {
  const changes = useChanges();
  const send: WebhookChanges['send'] = async (call) => {
    const result = await changes.run(call);
    if (result === null) {
      return null;
    }
    if (isRefused(result)) {
      changes.say(problemOf(result));
      return null;
    }
    return result;
  };
  return { ...changes, send };
}
