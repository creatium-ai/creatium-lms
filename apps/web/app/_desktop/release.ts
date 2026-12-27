import 'server-only';
import { createPublicKey, verify } from 'node:crypto';
import { DesktopEnvelope, DesktopManifest, DesktopMirror } from '@open-lms/contracts';
import type { z } from 'zod';

export type Release = z.infer<typeof DesktopManifest> & { base: string };

// The operator pins the release authority independently of the mirror.
// Invalid configuration hides both the links and the routes.
export function release(): Release | null {
  const {
    DESKTOP_DOWNLOADS_URL: base,
    DESKTOP_RELEASE: envelope,
    DESKTOP_PUBLIC_KEY: key,
  } = process.env;
  if (!base || !envelope || !key || envelope.length > 16384) {
    return null;
  }
  try {
    const url = new URL(DesktopMirror.parse(base));
    const publicKey = createPublicKey({
      key: Buffer.from(key, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const { payload, signature } = DesktopEnvelope.parse(JSON.parse(envelope));
    const data = Buffer.from(payload, 'base64');
    if (
      publicKey.asymmetricKeyType !== 'ed25519' ||
      !verify(null, data, publicKey, Buffer.from(signature, 'base64'))
    ) {
      return null;
    }
    return {
      ...DesktopManifest.parse(JSON.parse(data.toString('utf8'))),
      base: url.href.replace(/\/$/, '') + '/',
    };
  } catch {
    return null;
  }
}
