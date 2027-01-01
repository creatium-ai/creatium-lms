import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  deleteDraftAction,
  stopPolicyAction,
  type DeleteResult,
  type StopResult,
} from '../_actions';
import { POLICIES_PATH, REMOVE, SAID, STOP } from '../_copy';
import { policyReason } from '../_reasons';
import type { Sending } from './useSending';

/** Deletes a draft that is kept, or stops using a published policy. Null for one not kept yet. */
export function useEnding({ base, keep, changes }: Pick<Sending, 'base' | 'keep' | 'changes'>) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  if (base === null) {
    return null;
  }
  const { id, revision, version } = base;
  const isDraft = version === 0;
  const took = (result: DeleteResult | StopResult): void => {
    if (result.kind === 'deleted') {
      router.replace(POLICIES_PATH);
    } else if (result.kind === 'stopped') {
      changes.say({ tone: 'done', text: SAID.stopped });
      keep(result.policy);
    } else {
      const { reason, requestId } = result;
      const unsure = reason === 'unreachable';
      changes.say({ tone: 'problem', text: policyReason(reason, requestId), unsure });
    }
  };
  const confirm = async (): Promise<void> => {
    setAsking(false);
    const end = isDraft ? deleteDraftAction : stopPolicyAction;
    const result = await changes.run<DeleteResult | StopResult>(() => end(id, revision));
    if (result) {
      took(result as DeleteResult | StopResult);
    }
  };
  return {
    words: isDraft ? REMOVE : STOP,
    asking,
    ask: () => setAsking(true),
    close: () => setAsking(false),
    confirm: () => void confirm(),
  };
}
