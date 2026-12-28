import 'server-only';
import { createHash } from 'node:crypto';
import { ConfirmCompanySignUpBody } from '@open-lms/contracts';
import { cookieOptions, type CookieReader, type CookieWriter } from '../_auth/token-cookies';
import { COMPANY_SIGN_UP_PATH } from '../admin/_entry/copy';

/**
 * What took the place of a right code, so a reload can stay on the password screen. No script can
 * read it, and it goes to the sign-up page alone. Each request has a cookie of
 * its own, named after a hash of its ID, so two tabs do not get in each other's way.
 */
const cookieOf = (id: string): string =>
  `lms_sign_up_proof_${createHash('sha256').update(id).digest('base64url')}`;
/** The longest the API lets a proof live. */
const SECONDS = 900;

const Proof = ConfirmCompanySignUpBody.shape.proof.unwrap();

export function keepProof(jar: CookieWriter, id: string, proof: string): void {
  jar.set(cookieOf(id), proof, cookieOptions(COMPANY_SIGN_UP_PATH, SECONDS));
}

export const proofOf = (jar: CookieReader, id: string): string | undefined =>
  Proof.safeParse(jar.get(cookieOf(id))?.value).data;

export function forgetProof(jar: CookieReader & CookieWriter, id: string): void {
  if (jar.get(cookieOf(id))) {
    jar.set(cookieOf(id), '', cookieOptions(COMPANY_SIGN_UP_PATH, 0));
  }
}
