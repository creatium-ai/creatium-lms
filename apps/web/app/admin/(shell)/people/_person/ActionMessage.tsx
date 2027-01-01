'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX, ReactNode } from 'react';
import {
  doneCopy,
  FAILED,
  REASON_COPY,
  SIGNED_OUT,
  UNPLACED_COPY,
  UNREACHABLE,
} from '../_copy/reasons';
import { isLeftToDo } from '../_copy/sign-in-code';
import { BroughtIntoView } from '../../../_ui/BroughtIntoView';
import type { PersonAction, Reason } from './rules';
import type { Outcome, PersonChanges, SentResult } from './usePersonChanges';

/** Where on the page a change was made, so its answer is shown next to it. */
export type Place = 'details' | 'account' | `role:${string}`;

export function placeOf(action: PersonAction): Place {
  if (action.kind === 'edit') {
    return 'details';
  }
  return action.kind === 'deactivate' || action.kind === 'reactivate'
    ? 'account'
    : `role:${action.role}`;
}

// These are shown in the form itself.
const ON_THE_FIELD: readonly Reason[] = [
  'email_taken',
  'email_fixed',
  'email_moved',
  'name_moved',
  'own_moved',
  'own_taken',
  'own_choice_gone',
  'manager_self',
  'manager_loop',
  'manager_gone',
];

const alert = (text: ReactNode, action?: ReactNode): JSX.Element => (
  <Notice tone="warning" role="alert" action={action}>
    {text}
  </Notice>
);
const status = (text: string): JSX.Element => (
  <Notice tone="info" role="status">
    {text}
  </Notice>
);

export function Reload({ onReload }: { onReload?: () => void }): JSX.Element {
  const router = useRouter();
  const reload = (): void => {
    onReload?.();
    router.refresh();
  };
  return (
    <Button size="sm" variant="secondary" onClick={reload}>
      Reload
    </Button>
  );
}

const failed = (id: string | null) => alert(id ? `${FAILED} Reference: ${id}` : FAILED);

function refusedMessage({ reason, keys }: Extract<SentResult, { kind: 'refused' }>) {
  if (keys?.length === 0) {
    return alert(UNPLACED_COPY[reason] ?? REASON_COPY[reason]);
  }
  return ON_THE_FIELD.includes(reason) ? null : alert(REASON_COPY[reason]);
}

function messageOf({ action, result }: Outcome, clear: () => void): JSX.Element | null {
  switch (result.kind) {
    case 'done': {
      const said = doneCopy(action, result.person, result.signInCode);
      return isLeftToDo(result.signInCode) ? alert(said) : status(said);
    }
    case 'company_limit':
      return alert(result.message);
    case 'refused':
      return result.reason === 'admin_review_needed'
        ? alert(REASON_COPY.admin_review_needed, <Reload onReload={clear} />)
        : refusedMessage(result);
    case 'unreachable':
      return alert(UNREACHABLE, <Reload onReload={clear} />);
    case 'failed':
      return failed(result.requestId);
    case 'signed_out':
      return status(SIGNED_OUT);
    default:
      return null;
  }
}

export interface ActionMessageProps {
  changes: PersonChanges;
  place: Place;
}

/** How the last change made at this place ended. A refusal is announced at once. */
export function ActionMessage({ changes, place }: ActionMessageProps): JSX.Element | null {
  const { outcome, pending, clear } = changes;
  if (pending && placeOf(pending) === place) {
    return <BroughtIntoView message={pending}>{status('Saving.')}</BroughtIntoView>;
  }
  if (!outcome || placeOf(outcome.action) !== place) {
    return null;
  }
  const said = messageOf(outcome, clear);
  return said ? <BroughtIntoView message={outcome}>{said}</BroughtIntoView> : null;
}
