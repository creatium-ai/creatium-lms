/** Set on the way back from signing in again, to open the password form. */
export const OPEN_PASSWORD = 'password';

export interface AccountAddresses {
  /** Sign in again, then change the password. */
  passwordAgain: string;
  /** Sign in again, then come back to the page. */
  again: string;
  /** The sign-in server asks the person to sign in and shows the code to scan. */
  turnOn: string;
}

/** Sign-in lives outside this app's pages, so each is a full page load. */
export function addressesOf(signInPath: string, page: string): AccountAddresses {
  const to = (query: Record<string, string>): string =>
    `${signInPath}?${new URLSearchParams(query).toString()}`;
  return {
    passwordAgain: to({ again: '1', returnTo: `${page}?${OPEN_PASSWORD}=1` }),
    again: to({ again: '1', returnTo: page }),
    turnOn: to({ setup: 'two-step', returnTo: page }),
  };
}
