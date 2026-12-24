import { createHmac, randomBytes } from 'node:crypto';
import { CompanySignInPass } from '@open-lms/contracts';

const PURPOSE = 'open-lms/company-sign-up/sign-in-pass/v1';
const LIFETIME_SECONDS = 60;

interface PassSettings {
  realm: string;
  clientSecret?: string;
}

/** The Keycloak authenticator uses the same purpose and the exact accounts client secret. */
export function signInPass(
  { realm, clientSecret }: PassSettings,
  userId: string,
  now = Date.now(),
  nonce = randomBytes(16),
): string | undefined {
  if (!clientSecret?.trim() || realm.toLowerCase() === 'master') {
    return undefined;
  }
  const key = createHmac('sha256', clientSecret).update(PURPOSE).digest();
  const id = Buffer.from(userId, 'utf8').toString('base64url');
  const expires = Math.floor(now / 1000) + LIFETIME_SECONDS;
  const payload = `${id}.${expires}.${nonce.toString('base64url')}`;
  const mac = createHmac('sha256', key).update(payload, 'ascii').digest('base64url');
  return CompanySignInPass.safeParse(`${payload}.${mac}`).data;
}
