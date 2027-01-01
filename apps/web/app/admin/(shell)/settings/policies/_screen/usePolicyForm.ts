import type { CompanyPolicy } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { newId } from '../../../../../_ui/new-id';
import { useAsk } from '../../sign-in/_screen/useAsk';
import { useChanges } from '../../sign-in/_screen/useChanges';
import {
  deleteDraftAction,
  savePolicyAction,
  type DeleteResult,
  type SaveResult,
} from '../_actions';
import { POLICIES_PATH, policyPath, publishedText, SAID } from '../_copy';
import { policyReason } from '../_reasons';
import {
  draftOf,
  errorsOf,
  givenOf,
  hasNewWords,
  type DraftErrors,
  type PolicyDraft,
} from '../_state/draft';

/** What the person is asked before people see something new. */
export type PublishAsk = 'first' | 'next';

const saidOf = ({ version }: CompanyPolicy, published: boolean): string => {
  if (published) {
    return publishedText(version);
  }
  return version === 0 ? SAID.draft : SAID.saved;
};

function useDraft(policy: CompanyPolicy | null) {
  const [draft, setDraft] = useState(() => draftOf(policy));
  const [errors, setErrors] = useState<DraftErrors>({});
  const set = (change: Partial<PolicyDraft>): void => {
    setErrors({});
    setDraft((before) => ({ ...before, ...change }));
  };
  const check = (): boolean => {
    const wrong = errorsOf(draft);
    setErrors(wrong);
    return Object.keys(wrong).length === 0;
  };
  return { draft, errors, set, check };
}

/** Sends the form, and keeps what the next save starts from. */
function useSending(policy: CompanyPolicy | null, draft: PolicyDraft) {
  const router = useRouter();
  const changes = useChanges();
  // What the form was filled from. Not the newest: a save over a change unseen has to be refused.
  const [base, setBase] = useState(policy);
  // The same for each try, so that a lost answer never makes two.
  const [key] = useState(newId);
  const took = (result: SaveResult): void => {
    if (result.kind === 'refused') {
      changes.say({ tone: 'problem', text: policyReason(result.reason, result.requestId) });
      return;
    }
    const { policy: saved } = result;
    changes.say({ tone: 'done', text: saidOf(saved, saved.version !== (base?.version ?? 0)) });
    setBase(saved);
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
  return { base, changes, send };
}

/** Deletes a draft that is kept. Null for one that is not, and for a published policy. */
function useDeleting({ base, changes }: Pick<ReturnType<typeof useSending>, 'base' | 'changes'>) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  if (base === null || base.version > 0) {
    return null;
  }
  const { id, revision } = base;
  const confirm = async (): Promise<void> => {
    setAsking(false);
    const answer = await changes.run(() => deleteDraftAction(id, revision));
    const result = answer as DeleteResult | null;
    if (result?.kind === 'deleted') {
      router.replace(POLICIES_PATH);
    } else if (result) {
      changes.say({ tone: 'problem', text: policyReason(result.reason, result.requestId) });
    }
  };
  return {
    asking,
    ask: () => setAsking(true),
    close: () => setAsking(false),
    confirm: () => void confirm(),
  };
}

/** The form of one policy: `policy` is null for a new one. */
export function usePolicyForm(policy: CompanyPolicy | null) {
  const ask = useAsk<PublishAsk>();
  const { check, ...form } = useDraft(policy);
  const { draft } = form;
  const { base, changes, send } = useSending(policy, draft);
  const deleting = useDeleting({ base, changes });
  const isPublished = base !== null && base.version > 0;
  const publish = (): void => {
    if (!check()) {
      return;
    }
    if (isPublished && !hasNewWords(base, draft)) {
      void send(true);
      return;
    }
    ask.ask(isPublished ? 'next' : 'first');
  };
  const saveDraft = (): void => {
    if (check()) {
      void send(false);
    }
  };
  const confirm = (acceptAgain?: boolean): void => {
    ask.close();
    void send(true, acceptAgain);
  };
  return { ...form, isPublished, deleting, changes, ask, publish, saveDraft, confirm };
}

export type PolicyFormState = ReturnType<typeof usePolicyForm>;
