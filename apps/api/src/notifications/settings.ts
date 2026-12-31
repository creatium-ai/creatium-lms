import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

const account = z.object({
  client_email: z.email(),
  project_id: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  private_key: z.string().min(1),
});

export function pushSettings(env: Record<string, string | undefined>) {
  const value = env.PUSH_FCM_KEY;
  if (!value) {
    return undefined;
  }
  try {
    const fields = account.parse(JSON.parse(value));
    const key = createPrivateKey(fields.private_key);
    if (key.asymmetricKeyType === 'rsa' && (key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048) {
      return { key, email: fields.client_email, project: fields.project_id };
    }
  } catch {
    // Both JSON and key parser errors may include parts of the secret.
  }
  throw new Error(
    'PUSH_FCM_KEY must be service account JSON with client_email, project_id and a valid RSA private_key.',
  );
}

export type PushSettings = NonNullable<ReturnType<typeof pushSettings>>;
