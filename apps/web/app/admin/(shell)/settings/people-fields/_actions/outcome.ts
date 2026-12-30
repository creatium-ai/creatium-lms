import 'server-only';
import { OWN_FIELD_MADE_OTHERWISE } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure } from '../../../../../_api/admin-call';
import type { FieldReason } from '../_copy/reasons';

export interface Refused {
  kind: 'refused';
  reason: FieldReason;
  /** The API's reference for an error, for support. */
  requestId: string | null;
}

export const refused = (reason: FieldReason, requestId: string | null = null): Refused => ({
  kind: 'refused',
  reason,
  requestId,
});

const REASONS: Readonly<Record<ApiFailure['kind'], FieldReason>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'not_allowed',
  not_found: 'gone',
  conflict: 'moved',
  invalid: 'failed',
  too_broad: 'failed',
  unavailable: 'unreachable',
  // The API said yes, so the change may have been made.
  unreadable: 'unreachable',
  error: 'failed',
};

/** What the API names when it refuses a field for a reason of its own. */
const AT: Readonly<Partial<Record<ApiFailure['kind'], Readonly<Record<string, FieldReason>>>>> = {
  conflict: {
    'body.name': 'name_taken',
    limit: 'full',
    'body.key': 'made_and_gone',
    'body.options': 'moved',
    [OWN_FIELD_MADE_OTHERWISE]: 'made_otherwise',
  },
  invalid: { 'body.name': 'name_reserved' },
};

// After these the page no longer shows the fields as they are.
const SHOWS_FRESH: ReadonlySet<FieldReason> = new Set([
  'moved',
  'gone',
  'full',
  'name_taken',
  'made_and_gone',
  'made_otherwise',
]);

const showFresh = (): void => revalidatePath('/admin/settings/people-fields');

function whyNot(failure: ApiFailure): Refused {
  if (failure.kind === 'unavailable' && failure.reason === 'auth') {
    // Turned away before anything was done.
    return refused('failed');
  }
  const paths = 'paths' in failure ? (failure.paths ?? []) : [];
  const named = paths.flatMap((path) => AT[failure.kind]?.[path] ?? [])[0];
  const requestId = failure.kind === 'error' ? failure.requestId : null;
  return refused(named ?? REASONS[failure.kind], requestId);
}

/** Why the API said no, as a plain reason. */
export function reasonOf(failure: ApiFailure): Refused {
  const result = whyNot(failure);
  if (SHOWS_FRESH.has(result.reason)) {
    showFresh();
  }
  return result;
}

/** A change that was made: the page is read again, and the server's log names it by id only. */
export function changed(event: string, id: string): void {
  showFresh();
  console.info(`Fields for people: ${event} (${id}).`);
}
