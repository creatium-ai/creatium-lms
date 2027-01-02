import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { connectorApps, connectorConnections, consents, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { saveApp } from '../apps.js';
import { answerCoachUse, answerSource, type CoachSource } from '../coach-use.js';
import { saveOwnConnection } from '../connections.js';
import { startSignIn, takeSignIn } from '../sign-ins.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const OWN: PeoplePolicy = {
  mayAct: () => true,
  mayManage: () => true,
  mayAssign: () => false,
  canManageRoles: () => false,
  protectedRole: '',
  keptRoles: [],
};
const NOTICE = { noticeVersion: 'v1' };
/** One source of two accounts, and one of them has a second source of its own. */
const TICKETS: CoachSource = { source: 'tickets', providers: ['linear', 'jira'], ...NOTICE };
const DOCS: CoachSource = { source: 'docs', providers: ['jira'], ...NOTICE };
const SOURCES = { linear: [TICKETS], jira: [TICKETS, DOCS] };
type Account = keyof typeof SOURCES;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a no to a source at the same moment as', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let me: PeopleActor;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'consent_races');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());
  beforeEach(async () => {
    const organisationId = await seedOrganisation(db);
    const id = await seedPerson(db, organisationId, { status: 'active' });
    me = { id, organisationId, requestId: 'consent-race' };
    const accounts = ['linear', 'jira'].map((provider) => ({ organisationId, provider }));
    const key = { sealedKey: 'made-up', sealedWith: 'made-up' };
    await db
      .insert(connectorApps)
      .values(accounts.map((one) => ({ ...one, clientId: 'app', ...key })));
    await db
      .insert(connectorConnections)
      .values(accounts.map((one) => ({ ...one, userId: id, ...key, coachesMayUse: false })));
  });

  const allow = (provider: Account, on: Database = db) =>
    answerCoachUse(on, me, OWN, { provider, allowed: true, sources: SOURCES[provider] });
  const refuse = ({ source, providers }: CoachSource = TICKETS, on: Database = db) => {
    const { organisationId, id: userId } = me;
    return answerSource(
      on,
      { organisationId, userId, source, granted: false, ...NOTICE },
      providers,
    );
  };
  const connect = (provider: Account, on: Database = db) => {
    const key = { sealedKey: 'new', sealedWith: 'new' };
    return saveOwnConnection(on, me, OWN, {
      provider,
      ownClientId: 'app',
      ...key,
      agreed: { to: SOURCES[provider], at: new Date() },
    });
  };
  const disconnected = (provider: Account) =>
    db
      .delete(connectorConnections)
      .where(
        and(eq(connectorConnections.userId, me.id), eq(connectorConnections.provider, provider)),
      );

  /** The accounts that coaches may use, and the sources with a yes. */
  async function allowed(): Promise<string[]> {
    const accounts = await db
      .select({ name: connectorConnections.provider })
      .from(connectorConnections)
      .where(
        and(eq(connectorConnections.userId, me.id), eq(connectorConnections.coachesMayUse, true)),
      );
    const sources = await db
      .select({ name: consents.source })
      .from(consents)
      .where(and(eq(consents.userId, me.id), eq(consents.granted, true)));
    return [...accounts, ...sources].map(({ name }) => name).sort();
  }

  it('a yes for one account turns that account off too', async () => {
    await whileChanging(
      real,
      (other) => allow('linear', partOf(other)),
      () => refuse(),
    );

    expect(await allowed()).toEqual([]);
  });

  it('a yes for one account is not brought back by a later yes for another one', async () => {
    await whileChanging(
      real,
      (other) => allow('linear', partOf(other)),
      () => refuse(),
    );

    await allow('jira');

    expect(await allowed()).toEqual(['docs', 'jira', 'tickets']);
  });

  it('a yes that comes after it leaves only that account on', async () => {
    await allow('jira');

    await whileChanging(
      real,
      (other) => refuse(TICKETS, partOf(other)),
      () => allow('linear'),
    );

    expect(await allowed()).toEqual(['docs', 'linear', 'tickets']);
  });

  it('a new account turns that account off too', async () => {
    await disconnected('linear');

    await whileChanging(
      real,
      (other) => connect('linear', partOf(other)),
      () => refuse(),
    );

    expect(await allowed()).toEqual([]);
  });

  it('a yes that was asked for later and saved sooner still counts', async () => {
    await db.transaction(async (tx) => {
      // Its transaction is open before the yes begins, and holds nothing yet.
      await tx.select().from(consents).where(eq(consents.userId, me.id));
      await allow('linear');
      await refuse(TICKETS, tx);
    });

    expect(await allowed()).toEqual([]);
  });

  it('their account being closed to them still counts', async () => {
    await allow('linear');
    const { id } = me;
    const deactivated = { status: 'deactivated', deactivatedAt: new Date() } as const;

    await whileChanging(
      real,
      (other) => other.update(users).set(deactivated).where(eq(users.id, id)),
      () => refuse(),
    );

    expect(await allowed()).toEqual([]);
  });

  it('the same no is fine for both', async () => {
    await allow('linear');

    await whileChanging(
      real,
      (other) => refuse(TICKETS, partOf(other)),
      () => refuse(),
    );

    expect(await allowed()).toEqual([]);
  });

  it('a no to another source of the same account leaves both off, and neither waits forever', async () => {
    await allow('linear');
    await allow('jira');

    await Promise.all([refuse(TICKETS), refuse(DOCS), refuse(TICKETS), refuse(DOCS)]);

    expect(await allowed()).toEqual([]);
  });

  describe('an account that is being connected', () => {
    beforeEach(() => disconnected('linear'));

    /** Leaves for the provider with a yes, and gives what coming back does. */
    async function leave(provider: Account) {
      const person = { organisationId: me.organisationId, userId: me.id };
      const stateHash = createHash('sha256').update(provider).digest('hex');
      const word = { sealedKey: 'word', sealedWith: 'word' };
      const signIn = { provider, coachesMayUse: true, readyMadeClientId: null, ...word };
      await startSignIn(db, person, { ...signIn, stateHash });
      return async (on: Database = db) => {
        const finishId = 'a'.repeat(64);
        const begun = await takeSignIn(on, person, stateHash, finishId);
        const key = { sealedKey: 'new', sealedWith: 'new' };
        const agreed = begun && { to: SOURCES[provider], at: begun.beganAt };
        return saveOwnConnection(
          on,
          me,
          OWN,
          { provider, ownClientId: 'app', ...key, agreed },
          finishId,
        );
      };
    }

    it('connects it without its yes, which was given before the no', async () => {
      const comeBack = await leave('linear');
      await refuse();

      expect(await comeBack()).toBe('saved');

      expect(await allowed()).toEqual([]);
    });

    it('is seen also when it is not saved yet as they come back', async () => {
      const comeBack = await leave('linear');

      await whileChanging(
        real,
        (other) => refuse(TICKETS, partOf(other)),
        () => comeBack(),
      );

      expect(await allowed()).toEqual([]);
    });

    it('stops an account of two sources when it is about one, and says yes to neither', async () => {
      await disconnected('jira');
      const comeBack = await leave('jira');
      await refuse(DOCS);

      await comeBack();

      expect(await allowed()).toEqual([]);
    });

    it('is not undone by a yes for another account meanwhile', async () => {
      const comeBack = await leave('linear');
      await refuse();
      await allow('jira');

      await comeBack();

      expect(await allowed()).toEqual(['docs', 'jira', 'tickets']);
    });

    it('stops one that was on and is connected again', async () => {
      await allow('jira');
      const comeBack = await leave('jira');
      await refuse();

      await comeBack();

      expect(await allowed()).toEqual(['docs']);
    });

    it('leaves the yes of an account that they went to connect after it', async () => {
      const no = await refuse();
      // Sign-in starts are rounded down to milliseconds. A refusal in the same millisecond can win.
      await real.pool.query("SELECT pg_sleep_until($1::timestamptz + interval '1 millisecond')", [
        no.recordedAt,
      ]);
      const comeBack = await leave('linear');

      await comeBack();

      expect(await allowed()).toEqual(['linear', 'tickets']);
    });
  });
});

describe.skipIf(!url)('two admins who add the first app at once', { timeout: 60_000 }, () => {
  it('have whoever connected through the first one connect again', async () => {
    const real = await openRealPostgres(url ?? '', 'first_app_races');
    const db = real.db as unknown as TestDb;
    try {
      const organisationId = await seedOrganisation(db);
      const id = await seedPerson(db, organisationId, { status: 'active' });
      const me = { id, organisationId, requestId: 'first-app-race' };
      const key = { provider: 'jira', sealedKey: 'made-up', sealedWith: 'made-up' };
      const add = (clientId: string, on: Database = db) =>
        saveApp(on, me, OWN, { ...key, clientId });
      const answer = await whileChanging(
        real,
        async (other) => {
          await add('one', partOf(other));
          await other.insert(connectorConnections).values({ organisationId, userId: id, ...key });
        },
        () => add('two'),
      );
      expect(answer).toBe('saved');
      const problem = { problem: connectorConnections.problem };
      expect(await db.select(problem).from(connectorConnections)).toEqual([
        { problem: 'key_refused' },
      ]);
    } finally {
      await real.close();
    }
  });
});
