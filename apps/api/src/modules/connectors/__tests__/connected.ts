import { schema } from '@open-lms/db';
import { seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { type SecretBox } from '../secret-box.js';

/** A new company with one person who connected an account, due for a sync at `at`. Gives its id. */
export async function connect({ db }: OpenTestDb, box: SecretBox, at: number) {
  const organisationId = await seedOrganisation(db);
  const userId = await seedPerson(db, organisationId, { status: 'active' });
  const owner = { organisationId, provider: 'hubspot' };
  await db.insert(schema.connectorApps).values({
    ...owner,
    clientId: 'sample',
    ...box.seal('sample', { ...owner, use: 'app' }),
  });
  await db.insert(schema.connectorConnections).values({
    ...owner,
    userId,
    ...box.seal('sample', { ...owner, userId }),
    nextSyncAt: new Date(at),
  });
  return organisationId;
}
