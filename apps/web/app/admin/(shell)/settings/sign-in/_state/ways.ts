import type { SignInWays } from '../../../../../_auth/sign-in-ways';
import * as C from '../_copy/providers';

export interface WayToShow {
  key: string;
  name: string;
  /** More about it, for the person who sets it up. */
  note: string;
}

/** The ways to sign in that are on, in the order of the sign-in page. */
export function waysToShow(ways: SignInWays): WayToShow[] {
  if (ways.kind === 'unknown') {
    return [];
  }
  return [
    ...(ways.emailCode ? [{ key: ':code', name: C.EMAIL_CODE, note: C.EMAIL_CODE_NOTE }] : []),
    ...(ways.password ? [{ key: ':password', name: C.PASSWORD, note: C.PASSWORD_NOTE }] : []),
    ...ways.providers.map(({ alias, label }) => ({
      key: alias,
      name: label ?? alias,
      note: label === null ? C.STRAIGHT : C.shortName(alias),
    })),
  ];
}
