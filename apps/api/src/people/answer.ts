import {
  ADMIN_GRANTS_CHANGED,
  DIRECT_MANAGER_PROBLEMS as MANAGER,
  OWN_VALUE_PROBLEMS as WHY,
  PERSON_ROLE_CHANGED,
  type Person,
} from '@open-lms/contracts';
import { type Outcome, type PeopleActor, type PersonRecord, type Refusal } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';

export function toPerson(record: PersonRecord): Person {
  return {
    id: record.id,
    email: record.email,
    displayName: record.displayName,
    status: record.status,
    hasSignedIn: record.hasSignedIn,
    source: record.source,
    roles: record.roles,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    deactivatedAt: record.deactivatedAt?.toISOString() ?? null,
    invite: null,
  };
}

export const NO_SUCH_PERSON = 'There is no such person';
/** Said wherever a role is refused to a deactivated person: across the organisation or over a unit. */
export const PERSON_DEACTIVATED = 'This person is deactivated';
const forbidden = (message: string) => () => new ApiError('forbidden', message);
const conflict = (message: string) => () => new ApiError('conflict', message);
/** With the reason as a path: a page tells them apart by it, not by the text. */
const conflictOf = (path: string, message: string) => () =>
  new ApiError('conflict', message, [{ path, message }]);

/** Someone else changed this field of the person since the caller read it. */
const movedOf = (field: string) => () => changedMeanwhile('this person', [field]);

// What the caller is told. No message names a person, an email or another organisation.
const REFUSALS: Record<Refusal, () => ApiError> = {
  not_found: () => new ApiError('not_found', NO_SUCH_PERSON),
  not_allowed: forbidden('You are not allowed to do this'),
  above_actor: forbidden('You cannot change a person who may do more than you'),
  role_above_actor: forbidden('You cannot give or remove a role that allows more than you may do'),
  role_changed: conflictOf(
    PERSON_ROLE_CHANGED,
    'This role was given again. Review it before removing it.',
  ),
  kept_roles_changed: conflictOf(
    ADMIN_GRANTS_CHANGED,
    'Review the Admin roles again before removing them.',
  ),
  deactivated: conflict(PERSON_DEACTIVATED),
  self: forbidden('You cannot deactivate yourself'),
  own_admin_role: forbidden('You cannot remove your own last role that manages roles'),
  last_holder: conflict('The organization must keep at least one active admin'),
  email_taken: conflict('A person with this email already exists'),
  email_fixed: conflict('This person has signed in, so their email can no longer be changed here'),
  email_moved: movedOf('email'),
  name_moved: movedOf('displayName'),
  name_from_directory: conflict(
    "Your name comes from your organization's directory, so it can only be changed there",
  ),
  own_field_gone: conflictOf(WHY.fieldGone, 'This field is no longer there'),
  own_value_wrong: () =>
    new ApiError('validation_failed', 'This is not something the field can hold'),
  own_choice_gone: conflictOf(WHY.choiceGone, 'This choice is no longer in the list'),
  own_value_moved: conflictOf(WHY.changedSince, 'Someone else changed this, so nothing was saved'),
  // Not who: the caller may not be allowed to see them.
  own_value_taken: conflictOf(
    WHY.taken,
    'Somebody already has this, and no two people can have the same',
  ),
  manager_self: conflictOf(MANAGER.self, 'Nobody can be their own direct manager'),
  manager_loop: conflictOf(
    MANAGER.loop,
    'This person is above the one chosen, so they cannot also report to them',
  ),
  manager_gone: conflictOf(MANAGER.gone, 'This person is deactivated or no longer here'),
  manager_moved: movedOf('directManagerId'),
  start_date_moved: movedOf('startDate'),
};

export const refusalOf = (reason: Refusal): ApiError => REFUSALS[reason]();

export function personOr(outcome: Outcome): Person {
  if (!outcome.ok) {
    throw refusalOf(outcome.refused);
  }
  return toPerson(outcome.person);
}

export const actorOf = (principal: Principal, requestId: string): PeopleActor => ({
  id: principal.id,
  organisationId: principal.organisationId,
  requestId,
  ...(principal.assistant && { via: principal.assistant.client }),
});
