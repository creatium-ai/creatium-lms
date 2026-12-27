import { createPublicKey, verify } from 'node:crypto';
import { DesktopEnvelope, DesktopManifest, DesktopMirror } from '@open-lms/contracts';

// A direct API call must not bypass the signed-release check on the downloads page.
export function hasDesktopRelease(): boolean {
  const {
    DESKTOP_DOWNLOADS_URL: base,
    DESKTOP_RELEASE: envelope,
    DESKTOP_PUBLIC_KEY: key,
  } = process.env;
  if (!base || !envelope || !key || envelope.length > 16384) {
    return false;
  }
  try {
    DesktopMirror.parse(base);
    const publicKey = createPublicKey({
      key: Buffer.from(key, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const { payload, signature } = DesktopEnvelope.parse(JSON.parse(envelope));
    const data = Buffer.from(payload, 'base64');
    return (
      publicKey.asymmetricKeyType === 'ed25519' &&
      verify(null, data, publicKey, Buffer.from(signature, 'base64')) &&
      DesktopManifest.safeParse(JSON.parse(data.toString('utf8'))).success
    );
  } catch {
    return false;
  }
}
