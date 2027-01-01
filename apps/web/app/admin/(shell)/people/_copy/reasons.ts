import type { Person, SignInCode } from '@open-lms/contracts';
import type { Field } from '../_actions/fields';
import type { PersonAction, Reason, RoleBlock } from '../_person/rules';
import { BY_HAND, roleLabel, sourceLabel } from './roles';
import { signInCodeCopy } from './sign-in-code';

const ROLE_ABOVE_YOU =
  'This role allows more than your own roles do, so you cannot give or remove it.';
const DEACTIVATED = 'This person is deactivated, so they cannot be given this role.';

/**
 * Why a role's switch, or its Remove, is off before any click. One set of words for the person
 * page and the Roles page.
 */
export const ROLE_BLOCK_COPY: Readonly<Record<RoleBlock, string>> = {
  role_above_you: ROLE_ABOVE_YOU,
  not_by_hand: 'Not given by hand, so it cannot be removed here.',
  own_last_manager:
    'This is your last role that lets you manage roles, so you cannot remove it. Ask another admin.',
  deactivated: DEACTIVATED,
  no_longer_given: 'This role is no longer given to anyone new.',
};

/** Why the API said no, in words for the person who clicked. One line per reason the API has. */
export const REASON_COPY: Readonly<Record<Reason, string>> = {
  permission_lost:
    'You no longer have permission to do this. Your access changed while this page was open.',
  above_you: 'This person has permissions you do not have, so you cannot change them.',
  yourself: 'You cannot deactivate your own account.',
  role_above_you: ROLE_ABOVE_YOU,
  role_changed: 'Review the role again before removing it.',
  admin_review_needed: 'Reload to review the Admin role again before removing it.',
  own_admin_role:
    'You cannot remove your own last role that lets you manage roles. Ask another admin to do it.',
  not_allowed: 'The server did not allow this change.',
  last_it_admin:
    'This is the last active admin. First give the Admin role to someone else who has signed in.',
  email_taken: 'Another person already uses this email.',
  email_fixed:
    'This person signed in after you opened the page, so their email can no longer be changed.',
  email_moved: 'Someone else changed this email meanwhile, so nothing was saved.',
  name_moved: 'Someone else changed this name. Nothing was saved.',
  own_moved: 'Someone else changed this meanwhile, so nothing was saved.',
  own_taken: 'Somebody already has this, and no two people can have the same.',
  own_choice_gone: 'This choice was deleted meanwhile. Choose another one.',
  own_field_gone:
    'One of these fields was deleted meanwhile, so nothing was saved. Save again to keep the rest.',
  manager_self: 'Nobody can be their own direct manager.',
  manager_loop:
    'They already report to this person, directly or through others. Choose someone else.',
  manager_gone: 'This person was deactivated or removed meanwhile. Choose someone else.',
  deactivated: DEACTIVATED,
  conflict: 'This change does not fit the person as they are now. Check them and try again.',
};

/** The same above the form, when it is not known at which field. */
export const UNPLACED_COPY: Readonly<Partial<Record<Reason, string>>> = {
  own_taken:
    'Somebody already has one of these, in a field where no two people can have the same. Nothing was saved.',
  own_choice_gone: 'A choice was deleted meanwhile, so nothing was saved. Look at the lists again.',
};

export const EMAIL_FIXED_HINT =
  'Fixed after the first sign-in, because sign-in is matched on this address.';
export const UNREACHABLE =
  'We did not get a clear answer from the server, so this change may or may not have been saved. Reload to see.';
export const FAILED = 'Something went wrong and the change was not saved. Try again.';
export const SIGNED_OUT = 'Your sign-in has changed. Reloading.';
export const STALE =
  'Someone else changed this person while you had the page open. You now see them as they are.';
export const READ_ONLY = 'You can see people, but not change them.';

export const FIELD_COPY: Readonly<Record<Field, string>> = {
  displayName: 'Enter a name of up to 200 characters.',
  email: 'Enter a valid email address of up to 254 characters.',
};

const stillFrom = (person: Person, role: string): string[] =>
  (person.roles.find((held) => held.role === role)?.sources ?? [])
    .filter((source) => source !== BY_HAND)
    .map(sourceLabel);

/** What to say once a change is saved. `person` is them after the change. */
export function doneCopy(action: PersonAction, person: Person, code?: SignInCode): string {
  const name = person.displayName ?? person.email;
  switch (action.kind) {
    case 'edit':
      return 'Saved.';
    case 'deactivate':
      return `${name} is deactivated and cannot sign in.`;
    case 'reactivate':
      return `${name} can sign in again.`;
    case 'give_role': {
      const given = `${name} now has the ${roleLabel(action.role)} role.`;
      return code ? `${given} ${signInCodeCopy(person, code)}` : given;
    }
    default: {
      const others = stillFrom(person, action.role);
      return others.length > 0
        ? `Removed here, but ${name} still has the ${roleLabel(action.role)} role from ${others.join(' and ')}.`
        : `${name} no longer has the ${roleLabel(action.role)} role.`;
    }
  }
}
