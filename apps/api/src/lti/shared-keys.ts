import { resealSharedKey, sharedKeysToReseal } from '@open-lms/db';
import { type LtiContext } from './context.js';
import { seal, sealedUnder, unseal } from './sealing.js';

/**
 * After the install got another key-encryption key: seals our keys for shared courses under it, so
 * that the one before can go. One that no longer opens stays as it is, and sending says so.
 */
export async function resealSharedKeys({ db, settings }: LtiContext): Promise<void> {
  const { keyEncryptionKeys: keys } = settings;
  if (!keys.previous) {
    return;
  }
  for (const key of await sharedKeysToReseal(db(), sealedUnder(keys.current))) {
    const open = unseal(key.sealedPrivateKey, key.kid, keys);
    if (open) {
      await resealSharedKey(db(), key, seal(open, key.kid, keys.current));
    }
  }
}
