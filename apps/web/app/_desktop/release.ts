import 'server-only';
import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';

const file = (extension: string) =>
  z.object({
    name: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,149}$/)
      .endsWith(extension),
    bytes: z
      .number()
      .int()
      .positive()
      .max(1024 ** 3),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  });
const manifest = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    version: z.string().regex(/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/),
    windows: file('.exe'),
    apple: file('.dmg'),
    intel: file('.dmg'),
  })
  .refine((data) => data.apple.name !== data.intel.name);

export type Release = z.infer<typeof manifest> & { base: string };

function mirror(base: string) {
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    return null;
  }
  return url;
}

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
    const url = mirror(base);
    if (!url) {
      return null;
    }
    const publicKey = createPublicKey({
      key: Buffer.from(key, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const { payload, signature } = z
      .object({ payload: z.base64(), signature: z.base64() })
      .parse(JSON.parse(envelope));
    const data = Buffer.from(payload, 'base64');
    if (
      publicKey.asymmetricKeyType !== 'ed25519' ||
      !verify(null, data, publicKey, Buffer.from(signature, 'base64'))
    ) {
      return null;
    }
    return {
      ...manifest.parse(JSON.parse(data.toString('utf8'))),
      base: url.href.replace(/\/$/, '') + '/',
    };
  } catch {
    return null;
  }
}
