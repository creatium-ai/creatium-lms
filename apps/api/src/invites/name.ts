import { type OpenInvite } from '@open-lms/db';
import { nameFrom, type AccountName } from '../company-sign-up/name.js';

/** Refused by the sign-in server in a person's name. The LMS keeps the name as it was typed. */
const NOT_IN_ACCOUNT_NAME = /[<>&"$%!#?§,;:*~/\\|^=[\]{}()\p{Cc}]/gu;

export interface JoiningName {
  displayName: string;
  account: AccountName;
}

/**
 * The name someone joins under: the one the LMS has, or else the one they typed, or else one made
 * from their address. The sign-in server stops a first sign-in that has not both parts of one.
 */
export function joiningName(
  { displayName, takesName, email }: Pick<OpenInvite, 'displayName' | 'takesName' | 'email'>,
  typed: string | undefined,
): JoiningName {
  const made = nameFrom(email);
  const name = displayName ?? (takesName ? typed : undefined) ?? made.displayName;
  const [firstName, ...rest] = name
    .replace(NOT_IN_ACCOUNT_NAME, ' ')
    .split(/\s+/)
    .filter((word) => word !== '');
  return {
    displayName: name,
    account: firstName ? { firstName, lastName: rest.join(' ') || '-' } : made.account,
  };
}
