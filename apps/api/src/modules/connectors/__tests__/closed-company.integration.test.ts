import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, expect, it, vi } from 'vitest';
import { hubspotProvider } from '@open-lms/connectors/providers';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { secretBox, type SecretBox } from '../secret-box.js';
import { syncDue } from '../sync.js';

afterEach(() => vi.unstubAllGlobals());

async function connect({ db }: OpenTestDb, box: SecretBox, at: number) {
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

it('stops before another provider request after closure and continues the next company', async () => {
  const t = await openTestDb();
  try {
    const box = secretBox(randomBytes(32));
    const first = await connect(t, box, 0);
    const second = await connect(t, box, 1);
    const requests: string[] = [];
    let sync = 0;
    vi.stubGlobal('fetch', async (url: URL | string) => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/token')) {
        sync++;
        return Response.json({ access_token: 'sample' });
      }
      if (pathname.endsWith('/introspect')) {
        return Response.json({ user_id: 1 });
      }
      if (pathname.includes('/owners/')) {
        if (sync === 1) {
          await t.db
            .update(schema.organisations)
            .set({ closedAt: new Date() })
            .where(eq(schema.organisations.id, first));
        }
        return Response.json({ results: [{ id: '1', userId: 1 }] });
      }
      requests.push(String(sync));
      return Response.json({ results: [] });
    });
    const personal = {
      returnUrl: 'https://lms.example.test/return',
      providers: [hubspotProvider()],
    };
    // One after the other: the answers above go by whose turn it is.
    await syncDue(t.db, { box, personal }, () => {}, 1);
    expect(requests).toEqual(['2', '2', '2']);
    const rows = await t.db.select().from(schema.connectorConnections);
    expect(rows.find((r) => r.organisationId === first)).toMatchObject({
      problem: null,
      lastSyncedAt: null,
    });
    expect(rows.find((r) => r.organisationId === second)).toMatchObject({
      problem: null,
      lastSyncedAt: expect.any(Date),
    });
  } finally {
    await t.close();
  }
});

it('rechecks a company before revoking an ended connection from a previously claimed batch', async () => {
  const t = await openTestDb();
  try {
    const box = secretBox(randomBytes(32));
    await connect(t, box, 0);
    await connect(t, box, 1);
    await t.db.update(schema.users).set({ status: 'deactivated', deactivatedAt: new Date() });
    const revoke = vi.fn(async () => {
      // Either connection can be returned first. Close both during that first provider call.
      await t.db.update(schema.organisations).set({ closedAt: new Date() });
    });
    const personal = {
      returnUrl: 'https://lms.example.test/return',
      providers: [{ ...hubspotProvider(), revoke }],
    };
    await syncDue(t.db, { box, personal }, () => {});
    expect(revoke).toHaveBeenCalledTimes(1);
  } finally {
    await t.close();
  }
});
