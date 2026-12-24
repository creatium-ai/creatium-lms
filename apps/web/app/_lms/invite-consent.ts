import 'server-only';
import { ATTEMPT_SECONDS } from '../_auth/attempt';
import { cookieOptions, type CookieReader, type CookieWriter } from '../_auth/token-cookies';

/**
 * Which invite this browser said yes to. Only the button on the page of the invite leads here, by
 * a form that another site cannot send, so a link alone never puts anyone into a company.
 */
const COOKIE = 'lms_invite';
const PATH = '/invite';
const JOIN = /^\/invite\/([\w-]+)\/join$/;

export const joinPathOf = (token: string): string => `${PATH}/${encodeURIComponent(token)}/join`;

export function agreeToInvite(jar: CookieWriter, returnTo: string): void {
  const token = JOIN.exec(returnTo)?.[1];
  if (token) {
    jar.set(COOKIE, token, cookieOptions(PATH, ATTEMPT_SECONDS));
  }
}

export const agreedTo = (jar: CookieReader, token: string): boolean =>
  jar.get(COOKIE)?.value === token;

export const forgetInvite = (jar: CookieWriter): void => {
  jar.set(COOKIE, '', cookieOptions(PATH, 0));
};
