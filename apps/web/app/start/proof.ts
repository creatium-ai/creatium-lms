import 'server-only';
import { ConfirmCompanySignUpBody } from '@open-lms/contracts';
import { z } from 'zod';
import { cookieOptions, type CookieReader, type CookieWriter } from '../_auth/token-cookies';
import { COMPANY_SIGN_UP_PATH } from '../admin/_entry/copy';

/**
 * What took the place of a right code, so a reload can stay on the password screen. No script can
 * read it, and it goes to the sign-up page alone.
 */
const COOKIE = 'lms_sign_up_proof';
/** The longest the API lets a proof live. */
const SECONDS = 900;

const { id, proof } = ConfirmCompanySignUpBody.shape;
const Kept = z.object({ id, proof: proof.unwrap() });
type Kept = z.infer<typeof Kept>;

export function keepProof(jar: CookieWriter, kept: Kept): void {
  const value = `${kept.id}.${kept.proof}`;
  jar.set(COOKIE, value, cookieOptions(COMPANY_SIGN_UP_PATH, SECONDS));
}

export function proofIn(jar: CookieReader): Kept | undefined {
  const [id, proof] = (jar.get(COOKIE)?.value ?? '').split('.');
  return Kept.safeParse({ id, proof }).data;
}

export const forgetProof = (jar: CookieWriter): void => {
  jar.set(COOKIE, '', cookieOptions(COMPANY_SIGN_UP_PATH, 0));
};
