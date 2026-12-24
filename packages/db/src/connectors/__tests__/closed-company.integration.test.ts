import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { openTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { connectorApps, organisations } from '../../schema.js';
import { findApp, resealApp } from '../apps.js';

it('neither opens nor reseals a connector app while its company is closed', async () => {
  const { db, close } = await openTestDb();
  try {
    const first = await seedOrganisation(db);
    const other = await seedOrganisation(db);
    const previous = {
      provider: 'calendar',
      clientId: 'sample',
      sealedKey: 'old',
      sealedWith: 'one',
    };
    const next = { sealedKey: 'updated', sealedWith: 'two' };
    await db
      .insert(connectorApps)
      .values([first, other].map((organisationId) => ({ organisationId, ...previous })));
    const setClosed = (closedAt: Date | null) =>
      db.update(organisations).set({ closedAt }).where(eq(organisations.id, first));
    await setClosed(new Date());
    expect(await findApp(db, first, 'calendar')).toBeUndefined();
    expect(await findApp(db, other, 'calendar')).toEqual(previous);
    for (const org of [first, other]) {
      await resealApp(db, org, previous, next);
    }
    await setClosed(null);
    expect(await findApp(db, first, 'calendar')).toEqual(previous);
    expect(await findApp(db, other, 'calendar')).toEqual({ ...previous, ...next });
  } finally {
    await close();
  }
});
