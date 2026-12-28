import { schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { and, eq, ne } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  meetAt,
  openRealWorld,
  POSTGRES_URL,
  statusesOf,
  type RealWorld,
} from '../../__tests__/at-once.js';
import { scimClient } from '../../__tests__/scim.js';
import { type Actor } from '../../__tests__/world.js';
import { fakeMailer } from '../../mail/mailer.js';

const { users } = schema;
const FORMER = { status: 'deactivated', deactivatedAt: new Date() } as const;
const SCIM_USER = 'urn:ietf:params:scim:schemas:core:2.0:User';
/** Three are there: two admins, and the one who set up the directory. */
const PLACES = 4;
let emails = 0;
const anEmail = () => `new${(emails += 1)}@example.test`;

describe.skipIf(!POSTGRES_URL)('the last place of a company', () => {
  let world: RealWorld;
  let one: Actor;
  let two: Actor;
  /** Made before the two requests start: making a person would itself wait at the gate. */
  let former: Record<'one' | 'two', string>;
  let directory: Awaited<ReturnType<typeof scimClient>>;

  beforeAll(async () => {
    const invites = { mailer: fakeMailer(), webOrigin: 'http://lms.test' };
    world = await openRealWorld('last_place', { invites });
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await world.close();
  });
  beforeEach(async () => {
    vi.unstubAllEnvs();
    [one, two] = await world.twoAdmins();
    directory = await scimClient(world, one.organisationId);
    former = { one: await formerPerson(), two: await formerPerson() };
    vi.stubEnv('COMPANY_MAX_PEOPLE', String(PLACES));
  });

  const formerPerson = () => seedPerson(world.db, one.organisationId, FORMER);
  const taken = () =>
    world.db.$count(
      users,
      and(eq(users.organisationId, one.organisationId), ne(users.status, 'deactivated')),
    );
  const doors = {
    add: (by: Actor) => by.call('post', '/people', { email: anEmail(), displayName: 'New' }),
    invite: (by: Actor) => by.call('post', '/invites', { emails: [anEmail()] }),
    bringBack: (by: Actor) =>
      by.call('post', `/people/${by === one ? former.one : former.two}/reactivate`),
    import: (by: Actor) =>
      by.upload('/people/import', Buffer.from(`email\n${anEmail()}`), 'text/csv', 'post'),
    sync: () =>
      directory.call('post', '/Users', { schemas: [SCIM_USER], userName: anEmail(), active: true }),
  };

  it.each([
    ['add', 'add'],
    ['add', 'invite'],
    ['invite', 'invite'],
    ['invite', 'bringBack'],
    ['bringBack', 'bringBack'],
    ['add', 'bringBack'],
    ['add', 'sync'],
    ['bringBack', 'sync'],
    ['sync', 'sync'],
    ['import', 'import'],
    ['import', 'invite'],
    ['import', 'bringBack'],
    ['sync', 'import'],
  ] as const)('goes to one of two: %s and %s', async (first, second) => {
    const sent = await meetAt(world.real, 'users', [
      () => doors[first](one),
      () => doors[second](two),
    ]);

    const statuses = statusesOf(sent);
    expect(statuses.filter((status) => status < 300)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409 || status === 403)).toHaveLength(1);
    expect(await taken()).toBe(PLACES);
  });

  it('is given to one person, whom an admin and the directory bring back at once', async () => {
    const userName = anEmail();
    const add = () => directory.call('post', '/Users', { schemas: [SCIM_USER], userName });
    const { id } = (await add()).body as { id: string };
    await directory.call('delete', `/Users/${id}`);

    const [synced, byHand] = await meetAt(world.real, 'users', [
      add,
      () => one.call('post', `/people/${id}/reactivate`),
    ]);

    // The directory is told to try again; the admin is not shown a fault of the server.
    expect([201, 409, 503]).toContain(synced.status);
    expect([200, 409]).toContain(byHand.status);
    expect(await taken()).toBe(PLACES);
  });
});
