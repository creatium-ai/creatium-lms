import type { CompanyPolicy } from '@open-lms/contracts';
import { useState } from 'react';
import { useFocusOn } from '../../people-fields/_screen/useFocusOn';
import { useAsk } from '../../sign-in/_screen/useAsk';
import {
  draftOf,
  errorsOf,
  hasNewWords,
  type DraftErrors,
  type PolicyDraft,
} from '../_state/draft';
import { useEnding } from './useEnding';
import { useSending } from './useSending';

/** What the person is asked before people see something new, or are asked to accept it. */
export type PublishAsk = 'first' | 'next' | 'turnedOn';

/** The first field in the form that is wrong. */
const WRONG = 'form[data-policy] [aria-invalid="true"]';

function useDraft(policy: CompanyPolicy | null) {
  const [draft, setDraft] = useState(() => draftOf(policy));
  const [errors, setErrors] = useState<DraftErrors>({});
  const focusOn = useFocusOn();
  const set = (change: Partial<PolicyDraft>): void => {
    setErrors({});
    setDraft((before) => ({ ...before, ...change }));
  };
  const check = (): boolean => {
    const wrong = errorsOf(draft);
    setErrors(wrong);
    const isRight = Object.keys(wrong).length === 0;
    if (!isRight) {
      focusOn(WRONG);
    }
    return isRight;
  };
  return { draft, errors, set, check };
}

/** The form of one policy: `policy` is null for a new one. */
export function usePolicyForm(policy: CompanyPolicy | null) {
  const ask = useAsk<PublishAsk>();
  const { check, ...form } = useDraft(policy);
  const { draft } = form;
  const { base, keep, changes, send } = useSending(policy, draft);
  const ending = useEnding({ base, keep, changes });
  const isPublished = base !== null && base.version > 0;
  const publish = (): void => {
    if (!check()) {
      return;
    }
    if (!isPublished) {
      ask.ask('first');
    } else if (hasNewWords(base, draft)) {
      ask.ask('next');
    } else if (draft.mustAccept && !base.mustAccept) {
      ask.ask('turnedOn');
    } else {
      void send(true);
    }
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
  // The page may not show yet what this form did, or show more than it knows.
  const stopped = [policy, base].find((one) => one !== null && one.stoppedAt !== null) ?? null;
  return { ...form, isPublished, stopped, ending, changes, ask, publish, saveDraft, confirm };
}

export type PolicyFormState = ReturnType<typeof usePolicyForm>;
