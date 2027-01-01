import { setTimeout as sleep } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmDomainJoin, saveDomainJoin } from '../domain-join.js';
import { updateDomainJoinSettings } from '../domain-join-settings.js';
import { createPerson } from '../people/edit.js';
import { domainJoinDomains, domainJoinSettings, organisations, users } from '../schema.js';
import { policy, seedActor } from './people.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { type TestDb } from './test-db.js';
import { partOf, untilWaiting, whileChanging } from './while-changing.js';

// These checks need separate connections. PGlite serializes all transactions on one connection.
const url = process.env.TEST_POSTGRES_URL;
const codeHash = 'a'.repeat(64);
const provision = vi.fn(() => Promise.resolve(true));
const callbacks = {
  displayName: () => 'Sam',
  verify: (hash: string) => hash === codeHash,
  provision,
};

describe.skipIf(!url)('domain joining while another request holds the company', () => {
  let pg: RealPostgres;
  let organisationId: string;
  let slug: string;
  let domain: string;
  let serial = 0;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'domain_join');
  }, 60_000);
  beforeEach(async () => {
    provision.mockClear();
    slug = `school-${++serial}`;
    domain = `${slug}.example.test`;
    const [org] = await pg.db.insert(organisations).values({ name: 'School', slug }).returning();
    organisationId = org.id;
    await pg.db.insert(domainJoinSettings).values({ organisationId, enabled: true, version: 1 });
    await pg.db.insert(domainJoinDomains).values({ organisationId, domain });
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(() => pg.close());

  const start = async (local: string) => {
    const email = `${local}@${domain}`;
    const id = crypto.randomUUID();
    const request = { slug, id, email, codeHash, lifetimeMs: 60_000 };
    expect(await saveDomainJoin(pg.db, request)).toBe('School');
    return () => confirmDomainJoin(pg.db, { slug, id, maxTries: 5 }, callbacks);
  };

  const count = () => pg.db.$count(users, eq(users.organisationId, organisationId));
  const hold = (db: TestDb) =>
    db
      .select()
      .from(organisations)
      .where(eq(organisations.id, organisationId))
      .for('no key update');
  const race = (a: Awaited<ReturnType<typeof start>>, b: typeof a) =>
    whileChanging(
      pg,
      hold,
      () => Promise.all([a(), b()]),
      () => untilWaiting(pg, 2),
    );

  it('spends a code once when both confirmations are already under way', async () => {
    const confirm = await start('sam');
    const answers = await race(confirm, confirm);
    expect(answers.map((answer) => answer?.outcome).sort()).toEqual(['created', undefined]);
    expect(await count()).toBe(1);
    expect(provision).toHaveBeenCalledTimes(1);
  });

  it('spends both codes of one address when they arrive at once', async () => {
    const answers = await race(await start('sam'), await start('sam'));
    expect(answers.map((answer) => answer?.outcome).sort()).toEqual(['created', undefined]);
    expect(await count()).toBe(1);
  });

  it('gives the last seat to one of two employees', async () => {
    vi.stubEnv('COMPANY_MAX_PEOPLE', '1');
    const answers = await race(await start('sam'), await start('alex'));
    expect(answers.map((answer) => answer?.outcome).sort()).toEqual(['created', 'unavailable']);
    expect(await count()).toBe(1);
  });

  it.each([
    [undefined, 12],
    ['5', 5],
  ])('fills no more than the limit %s when twelve join at the same moment', async (limit, most) => {
    vi.stubEnv('COMPANY_MAX_PEOPLE', limit);
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => start('person' + i)));
    const answers = await Promise.all(all.map((confirm) => confirm()));
    expect(answers.filter((answer) => answer?.outcome === 'created')).toHaveLength(most);
    expect(answers.filter((answer) => answer?.outcome === 'unavailable')).toHaveLength(12 - most);
    expect(await count()).toBe(most);
  });

  it.each([undefined, '5'])(
    'lets the rest of the company go on while the sign-in server answers (limit %s)',
    async (limit) => {
      vi.stubEnv('COMPANY_MAX_PEOPLE', limit);
      const confirm = await start('sam');
      const admin = await seedActor(pg.db as unknown as TestDb, organisationId, 'it_admin');
      const written = vi.fn();
      provision.mockImplementationOnce(async () => {
        // Adding a person waits for every lock that a join could hold in its company.
        const person = { email: 'lee@' + domain, displayName: 'Lee' };
        const add = createPerson(pg.db, admin, policy('people'), person).then(written);
        await Promise.race([add, sleep(2000)]);
        expect(written).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
        return true;
      });
      expect((await confirm())?.outcome).toBe('created');
    },
  );

  it('checks the settings again after waiting for an admin to turn joining off', async () => {
    const admin = await seedActor(pg.db as unknown as TestDb, organisationId, 'it_admin');
    const confirm = await start('sam');
    const turnOff = async (db: TestDb) => {
      const result = await updateDomainJoinSettings(partOf(db), admin, policy('roles'), {
        enabled: false,
        version: 1,
        domains: [domain],
      });
      expect(result.status).toEqual('updated');
    };
    const answer = await whileChanging(pg, turnOff, confirm);
    expect(answer?.outcome).toBe('unavailable');
    expect(await count()).toBe(1);
  });

  it('can save settings while the same admin finishes adding a person', async () => {
    const admin = await seedActor(pg.db as unknown as TestDb, organisationId, 'it_admin');
    const pending = (db: TestDb) =>
      db.select().from(users).where(eq(users.id, admin.id)).for('no key update');
    const save = () =>
      updateDomainJoinSettings(pg.db, admin, policy('roles'), {
        enabled: false,
        version: 1,
        domains: [domain],
      });
    const add = async (db: TestDb) => {
      const person = { displayName: 'Jo', email: 'jo@' + domain };
      const result = await createPerson(partOf(db), admin, policy('people'), person);
      expect(result.ok).toBe(true);
    };
    expect((await whileChanging(pg, pending, save, add)).status).toBe('updated');
    expect(await count()).toBe(2);
  });
});
