import { createHash, randomBytes } from 'node:crypto';

/** The secret part of a link. Only its hash is stored; the value goes into the mail and nowhere else. */
export interface LinkSecret {
  value: string;
  hash: string;
}

export const hashOf = (value: string): string => createHash('sha256').update(value).digest('hex');

export function newLinkSecret(): LinkSecret {
  const value = randomBytes(32).toString('base64url');
  return { value, hash: hashOf(value) };
}

/**
 * Where the web app answers an invite. `webOrigin` is the install's public address. A company with
 * an address of its own gets it in the link; the link opens without it all the same.
 */
export const inviteUrl = (webOrigin: string, secret: LinkSecret, company?: string): string =>
  `${webOrigin}${company === undefined ? '' : `/${company}`}/invite/${secret.value}`;
