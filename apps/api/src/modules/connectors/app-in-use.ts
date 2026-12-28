import { type ProviderApp } from '@open-lms/connectors';
import { findApp, type Database } from '@open-lms/db';
import { type SecretBox } from './secret-box.js';

// An answer can get lost on its way, and the admin sends the same change again. What is there by
// now is then no longer what their page showed, though nobody else touched it.

interface Of {
  organisationId: string;
  provider: string;
}

/** Whether the company uses just this app: an own one with its secret, or null for the ready-made. */
export async function isInUse(
  db: Database,
  box: SecretBox,
  { organisationId, provider }: Of,
  app: ProviderApp | null,
): Promise<boolean> {
  const saved = await findApp(db, organisationId, provider);
  if (!saved || saved.clientId === null || app === null) {
    return saved?.clientId === null && app === null;
  }
  const secret = box.open(saved, { organisationId, provider, use: 'app' });
  return saved.clientId === app.clientId && secret === app.clientSecret;
}

/** Whether the company has no app at this provider. */
export const isNoneInUse = async (db: Database, { organisationId, provider }: Of) =>
  (await findApp(db, organisationId, provider)) === undefined;
