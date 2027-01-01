import type { CompanyPolicy } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { newId } from '../../../../../_ui/new-id';
import { useChanges } from '../../sign-in/_screen/useChanges';
import { savePolicyAction, type SaveResult } from '../_actions';
import { policyPath, publishedText, SAID } from '../_copy';
import { policyReason } from '../_reasons';
import { givenOf, hasNewWords, type PolicyDraft } from '../_state/draft';

const UNREACHABLE = 'unreachable';

const saidOf = ({ version }: CompanyPolicy, published: boolean): string => {
  if (published) {
    return publishedText(version);
  }
  return version === 0 ? SAID.draft : SAID.saved;
};

/** Whether the page shows what a save without an answer had sent: it was saved after all. */
const isArrived = (now: CompanyPolicy, base: CompanyPolicy, sent: PolicyDraft): boolean =>
  now.revision === base.revision + 1 &&
  now.mustAccept === sent.mustAccept &&
  !hasNewWords(now, sent);

/**
 * What the form was filled from. Not the newest: a save over a change unseen has to be refused. Only
 * a save of this form whose answer was lost is taken in, once the page shows it.
 */
function useBase(policy: CompanyPolicy | null) {
  const [base, setBase] = useState(policy);
  const [lost, setLost] = useState<PolicyDraft | null>(null);
  if (lost && policy && base && isArrived(policy, base, lost)) {
    setBase(policy);
    setLost(null);
  }
  const keep = (saved: CompanyPolicy): void => {
    setBase(saved);
    setLost(null);
  };
  return { base, keep, lost, setLost };
}

/** Sends the form, and keeps what the next save starts from. */
export function useSending(policy: CompanyPolicy | null, draft: PolicyDraft) {
  const router = useRouter();
  const changes = useChanges();
  const { base, keep, lost, setLost } = useBase(policy);
  // The same for each try, so that a lost answer never makes two.
  const [key] = useState(newId);
  const took = (result: SaveResult): void => {
    if (result.kind === 'refused') {
      const unsure = result.reason === UNREACHABLE;
      const reason = result.reason === 'moved' && lost ? 'maybe_saved' : result.reason;
      changes.say({ tone: 'problem', text: policyReason(reason, result.requestId), unsure });
      if (unsure) {
        setLost(draft);
      }
      return;
    }
    const { policy: saved } = result;
    changes.say({ tone: 'done', text: saidOf(saved, saved.version !== (base?.version ?? 0)) });
    keep(saved);
    if (base === null) {
      router.replace(policyPath(saved.id));
    }
  };
  const send = async (publish: boolean, acceptAgain?: boolean): Promise<void> => {
    const given = { ...givenOf(draft), publish };
    const body = base ? { ...given, revision: base.revision, acceptAgain } : { ...given, key };
    const result = await changes.run(() => savePolicyAction(base?.id ?? null, body));
    if (result) {
      took(result as SaveResult);
    }
  };
  return { base, keep, changes, send };
}

export type Sending = ReturnType<typeof useSending>;
