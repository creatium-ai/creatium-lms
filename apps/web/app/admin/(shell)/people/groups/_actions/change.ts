import 'server-only';
import {
  GroupChangesBody,
  GroupParams,
  GroupSeen,
  NewGroupBody,
  type Group,
} from '@open-lms/contracts';
import type { z } from 'zod';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { createGroup, deleteGroup, fetchGroup, updateGroup } from '../../../../../_api/groups';
import {
  FAILED,
  forgetShownGroups,
  GROUP_FIELDS,
  invalidOf,
  reasonOf,
  refused,
  SHOWS_FRESH,
  type Invalid,
  type Refused,
} from './outcome';

export type CreateResult = { kind: 'created'; id: string } | Invalid | Refused;
export type EditResult =
  | { kind: 'saved'; group: Group }
  /** Someone else changed the same first. `group` is how it is now, or null when it can't be read. */
  | { kind: 'moved'; group: Group | null }
  | Invalid
  | Refused;
/** `moved`: other people are in it than were seen, so it was kept. `group` is how it is now. */
export type DeleteResult = { kind: 'deleted' } | { kind: 'moved'; group: Group } | Refused;

const Seen = GroupSeen.required();

const issueNames = (error: z.ZodError): string[] =>
  error.issues.map((issue) => issue.path.join('.'));

const whyNot = (failure: ApiFailure, conflict: Refused['reason']): Invalid | Refused =>
  failure.kind === 'invalid' ? invalidOf(failure.paths) : reasonOf(failure, conflict);

/** A refusal, after which the screens read the group again when it may have changed. */
function refusal(failure: ApiFailure, conflict: Refused['reason']): Invalid | Refused {
  const result = whyNot(failure, conflict);
  if (result.kind === 'refused' && SHOWS_FRESH.has(result.reason)) {
    forgetShownGroups();
  }
  return result;
}

/** Makes a group by hand. The browser then goes to it. */
export async function makeGroup(input: unknown): Promise<CreateResult> {
  const body = NewGroupBody.safeParse(input);
  if (!body.success) {
    return invalidOf(issueNames(body.error));
  }
  const answer = await createGroup(body.data);
  if (!answer.ok) {
    // Drawing the page again could take the form away, and the reason with it.
    return whyNot(answer, 'name_taken');
  }
  forgetShownGroups();
  return { kind: 'created', id: answer.data.id };
}

const isMoved = (failure: ApiFailure): boolean =>
  failure.kind === 'conflict' &&
  [...GROUP_FIELDS, 'directoryPath'].some((field) => failure.paths?.includes(field) === true);

async function movedGroup(id: string): Promise<EditResult> {
  forgetShownGroups();
  const now = await fetchGroup(id);
  if (!now.ok && now.kind === 'not_found') {
    return refused('gone');
  }
  return { kind: 'moved', group: now.ok ? now.data : null };
}

/** Changes a group's details or its directory link. */
export async function changeGroup(id: unknown, changes: unknown): Promise<EditResult> {
  const params = GroupParams.safeParse({ id });
  if (!params.success) {
    return FAILED;
  }
  const body = GroupChangesBody.safeParse(changes);
  if (!body.success) {
    return invalidOf(issueNames(body.error));
  }
  const answer = await updateGroup(params.data.id, body.data);
  if (!answer.ok) {
    if (answer.kind === 'conflict' && answer.paths?.includes('body.directoryPath')) {
      return refused('path_taken');
    }
    return isMoved(answer) ? movedGroup(params.data.id) : refusal(answer, 'synced');
  }
  forgetShownGroups();
  return { kind: 'saved', group: answer.data };
}

// A 409 on delete that names nothing is a sync's group or one still in use; only a fresh read tells
// them apart.
async function whyNotDeleted(id: string, isMoved: boolean): Promise<DeleteResult> {
  const fresh = await fetchGroup(id);
  if (!fresh.ok) {
    return fresh.kind === 'not_found' ? refused('gone') : FAILED;
  }
  if (isMoved) {
    return { kind: 'moved', group: fresh.data };
  }
  return refused(fresh.data.source === 'manual' ? 'in_use' : 'synced');
}

/** Deletes a group made by hand and every membership in it. The people stay. */
export async function removeGroup(id: unknown, seen: unknown): Promise<DeleteResult> {
  const params = GroupParams.safeParse({ id });
  const people = Seen.safeParse(seen);
  if (!params.success || !people.success) {
    return FAILED;
  }
  const answer = await deleteGroup(params.data.id, people.data);
  if (answer.ok) {
    forgetShownGroups();
    return { kind: 'deleted' };
  }
  if (answer.kind === 'conflict') {
    forgetShownGroups();
    return whyNotDeleted(params.data.id, answer.paths?.includes('seenMembersHash') === true);
  }
  const result = refusal(answer, 'in_use');
  return result.kind === 'invalid' ? FAILED : result;
}
