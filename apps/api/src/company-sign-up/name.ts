export interface AccountName {
  firstName: string;
  lastName: string;
}

/**
 * The sign-up form does not ask for a name, but the sign-in server stops a first sign-in until
 * it has both parts of one. They come from the address: "asha.rao@…" gives "Asha Rao".
 */
export function nameFrom(
  email: string,
  fallback = 'admin',
): { displayName: string; account: AccountName } {
  const [mailbox] = email.split(/[@+]/, 1);
  const words = mailbox.match(/\p{L}[\p{L}\p{M}]*/gu) ?? [fallback];
  const [firstName, ...rest] = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return {
    displayName: [firstName, ...rest].join(' '),
    // Only the sign-in server sees the dash. The LMS keeps the display name.
    account: { firstName, lastName: rest.join(' ') || '-' },
  };
}
