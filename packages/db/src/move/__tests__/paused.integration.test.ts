import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anyone, tokenFor } from '../../__tests__/every-table-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { type WhichOrganisation } from '../../sign-in.js';
import { makeMoveCode } from '../leave.js';
import { connectMove, pauseForMove } from '../new-server.js';
import { findPersonOfPausedCompany } from '../paused.js';

const SUBJECT = 'admin-of-oak';
const FROM = { requestId: 'new-lms', policy: anyone };

let t: OpenTestDb;
let oak: string;
let admin: string;

/** The account's company is paused for a move. */
beforeAll(async () => {
  t = await openTestDb();
  oak = await seedOrganisation(t.db);
  await t.db
    .update(schema.organisations)
    .set({ slug: 'oak' })
    .where(eq(schema.organisations.id, oak));
  admin = await seedPerson(t.db, oak, { externalId: SUBJECT, status: 'active' });
  const codeHash = tokenFor('code').tokenHash;
  const keyHash = tokenFor('key').tokenHash;
  const actor = { id: admin, organisationId: oak, requestId: 'admin' };
  await makeMoveCode(t.db, actor, anyone, { codeHash, lifetimeMinutes: 60 });
  await connectMove(t.db, { codeHash, keyHash }, FROM);
  await pauseForMove(t.db, { keyHash, pauseHours: 12 }, FROM);
});
afterAll(() => t.close());

describe('a sign-in that may open one company only when the account has no other', () => {
  const alone = () => {
    const which = { in: oak, alone: true } as WhichOrganisation;
    return findPersonOfPausedCompany(t.db, SUBJECT, [], which);
  };

  it('finds the paused company, and nothing once the account has two', async () => {
    expect((await alone())?.id).toBe(admin);
    const pine = await seedOrganisation(t.db);
    await seedPerson(t.db, pine, { externalId: SUBJECT, status: 'active' });
    expect(await alone()).toBeUndefined();
    // The same company from a service that speaks for it is still found.
    expect((await findPersonOfPausedCompany(t.db, SUBJECT, [], { in: oak }))?.id).toBe(admin);
  });
});
