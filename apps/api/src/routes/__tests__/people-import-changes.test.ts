import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ErrorBody,
  IMPORT_LIMITS,
  ImportCheckResponse,
  ImportResponse,
  type ImportRow,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { allAudit, as, roleRows, seedPrincipal } from '../../__tests__/people.js';
import { type Principal } from '../../auth/principal.js';

let t: OpenTestDb;
let org: string;
let admin: Principal;
let ada: string;

beforeAll(async () => {
  t = await openTestDb();
});

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
  ada = await seedPerson(t.db, org, { email: 'ada@example.test', displayName: 'Ada' });
});

afterAll(async () => {
  await t.close();
});

const UPDATE = 'updateExisting=true';
const send = (path: string, file: string, caller = admin) =>
  as(t, caller).post(path).set('content-type', 'text/csv').send(file);
const check = async (file: string, caller = admin) =>
  ImportCheckResponse.parse((await send(`/people/import/check?${UPDATE}`, file, caller)).body);
const importSeen = (file: string, key = '', more = '') =>
  send(`/people/import?${UPDATE}&changes=${key}${more}`, file);
const importNow = (file: string, caller = admin) => send(`/people/import?${UPDATE}`, file, caller);
const lineOf = async (file: string, caller = admin): Promise<ImportRow> =>
  (await check(file, caller)).rows[0];
const personOf = async (id: string) =>
  (await t.db.select().from(schema.users).where(eq(schema.users.id, id)))[0];
const giveRole = (role: string, userId = ada) =>
  t.db.insert(schema.roleAssignments).values({ organisationId: org, userId, role });
const place = (orgUnitId: string, source = 'manual') =>
  t.db
    .insert(schema.orgUnitMembers)
    .values({ organisationId: org, orgUnitId, userId: ada, source });
const teamsOf = async (userId: string) =>
  (await t.db.select().from(schema.orgUnitMembers))
    .filter((row) => row.userId === userId)
    .map((row) => row.orgUnitId);
const recordsOf = async () => (await allAudit(t)).filter((row) => row.organisationId === org);

describe('checking a file with people who are here', () => {
  it('says what each thing is now and what it becomes, and changes nothing', async () => {
    const [sales] = [await seedUnit(t.db, org, { name: 'Sales' })];
    await seedUnit(t.db, org, { name: 'Support' });
    await place(sales);
    await giveRole('author');
    const file = 'email,name,team,role\n ADA@Example.test ,Ada Lovelace,support,Manager';

    const { counts, rows } = await check(file);

    expect(counts).toEqual({ new: 0, changed: 1, existing: 0, refused: 0 });
    expect(rows[0]).toMatchObject({
      line: 2,
      outcome: 'changed',
      changes: [
        { what: 'name', from: ['Ada'], to: ['Ada Lovelace'] },
        { what: 'team', from: ['Sales'], to: ['Support'] },
        { what: 'role', from: ['author'], to: ['author', 'manager'] },
      ],
    });
    expect((await personOf(ada)).displayName).toBe('Ada');
    expect(await recordsOf()).toEqual([]);
  });

  it.each([
    ['only the email', 'email\nada@example.test'],
    ['empty cells', 'email,name,team,role\nada@example.test,,,'],
    ['what they have already', 'email,name,team,role\nada@example.test, Ada ,SALES,manager'],
    ['learner, for someone with a role', 'email,role\nada@example.test,Learner'],
  ])('finds nothing to change in a line with %s', async (_what, file) => {
    await place(await seedUnit(t.db, org, { name: 'Sales' }));
    await giveRole('manager');
    expect(await lineOf(file)).toMatchObject({ outcome: 'existing' });
  });

  it('takes the two ways to write an accent, and the two admin roles, for the same', async () => {
    await t.db
      .update(schema.users)
      .set({ displayName: 'Zoé'.normalize('NFD') })
      .where(eq(schema.users.id, ada));
    await giveRole('it_admin');
    const file = `email,name,role\nada@example.test,${'Zoé'.normalize('NFC')},Admin`;
    expect(await lineOf(file)).toMatchObject({ outcome: 'existing' });
  });

  it('imports a role while keeping an unchanged legacy invisible name', async () => {
    const unseen = '\u200b';
    await t.db.update(schema.users).set({ displayName: unseen }).where(eq(schema.users.id, ada));
    const withName = (name: string) => `email,name,role\nada@example.test,${name},Manager`;

    expect(await lineOf(withName('\u200d'))).toMatchObject({
      outcome: 'refused',
      reason: 'invalid_name',
    });
    const file = withName(unseen);
    const checked = await check(file);
    expect(checked.rows[0]).toMatchObject({ outcome: 'changed' });
    expect(checked.rows[0].changes).toEqual([{ what: 'role', from: [], to: ['manager'] }]);
    const response = await importSeen(file, checked.changesKey).expect(200);
    expect(response.body).toMatchObject({ changed: 1 });
    expect((await personOf(ada)).displayName).toBe(unseen);
  });

  it.each([false, true])(
    'keeps an equivalent name when importing roles (directory: %s)',
    async (directory) => {
      if (directory) {
        await t.db
          .update(schema.users)
          .set({ source: 'scim', sourceId: 'a-1' })
          .where(eq(schema.users.id, ada));
      }
      const file = 'email,name,role\nada@example.test,\u202aAda,Manager';
      const checked = await check(file);
      expect(checked.rows[0]).toMatchObject({
        outcome: 'changed',
        changes: [{ what: 'role', from: [], to: ['manager'] }],
      });
      expect((await importSeen(file, checked.changesKey).expect(200)).body).toMatchObject({
        changed: 1,
      });
      expect((await personOf(ada)).displayName).toBe('Ada');
      expect(await roleRows(t, ada)).toContainEqual(expect.objectContaining({ role: 'manager' }));
    },
  );

  it('refuses another name for someone a directory keeps, but not a role or nothing new', async () => {
    await t.db
      .update(schema.users)
      .set({ source: 'scim', sourceId: 'a-1' })
      .where(eq(schema.users.id, ada));
    const outcomeOf = async (line: string) => {
      const { outcome, reason } = await lineOf(`email,name,role\nada@example.test,${line}`);
      return reason ?? outcome;
    };
    expect(await outcomeOf('Other,')).toBe('from_directory');
    expect(await outcomeOf('Other,Manager')).toBe('from_directory');
    expect(await outcomeOf('Ada,')).toBe('existing');
    expect(await outcomeOf('Ada,Manager')).toBe('changed');
  });

  it('places someone without a team, and moves someone out of one that was set by hand', async () => {
    const [sales, support] = [
      await seedUnit(t.db, org, { name: 'Sales' }),
      await seedUnit(t.db, org, { name: 'Support' }),
    ];
    const to = async (team: string) => {
      const file = `email,team\nada@example.test,${team}`;
      const { changes } = await lineOf(file);
      expect((await importNow(file)).body).toMatchObject({ changed: 1 });
      return { changes, teams: await teamsOf(ada) };
    };
    expect(await to('Sales')).toEqual({
      changes: [{ what: 'team', from: [], to: ['Sales'] }],
      teams: [sales],
    });
    expect(await to('Support')).toEqual({
      changes: [{ what: 'team', from: ['Sales'], to: ['Support'] }],
      teams: [support],
    });
  });

  it.each([
    ['in several teams', ['manual', 'manual'], 'several_teams'],
    ['whose one team comes from a directory', ['scim'], 'from_directory'],
  ])(
    'refuses to move someone %s, but not to a team they are in',
    async (_what, sources, reason) => {
      await seedUnit(t.db, org, { name: 'Other' });
      for (const [n, source] of sources.entries()) {
        await place(await seedUnit(t.db, org, { name: `Team ${n}` }), source);
      }
      const file = 'email,team\nada@example.test,';
      expect(await lineOf(`${file}Other`)).toMatchObject({ outcome: 'refused', reason });
      expect(await lineOf(`${file}Team 0`)).toMatchObject({ outcome: 'existing' });
    },
  );

  it.each([
    ['a deactivated person, whatever the line says', 'email\nada@example.test', 'deactivated'],
    ['a role that is not there', 'email,role\nada@example.test,Emperor', 'unknown_role'],
    ['a team that is not there', 'email,team\nada@example.test,Nowhere', 'unknown_team'],
    ['the admin role', 'email,role\nada@example.test,Admin', 'admin_role'],
    ['the IT admin role', 'email,role\nada@example.test,IT admin', 'role_not_allowed'],
    ['a name too long', `email,name\nada@example.test,${'x'.repeat(201)}`, 'invalid_name'],
  ])('refuses %s', async (_what, file, reason) => {
    if (reason === 'deactivated') {
      await t.db
        .update(schema.users)
        .set({ status: 'deactivated', deactivatedAt: new Date() })
        .where(eq(schema.users.id, ada));
    }
    expect(await lineOf(file)).toMatchObject({ outcome: 'refused', reason });
  });

  it('refuses to change a person who may do more than the caller', async () => {
    await giveRole('admin');
    const caller: Principal = { ...admin, roles: [], permissions: ['people.manage'] };
    const line = await lineOf('email,name\nada@example.test,Lower', caller);
    expect(line).toMatchObject({ outcome: 'refused', reason: 'above_you' });
  });

  it('shows everyone it changes, however many, before any it leaves alone', async () => {
    const count = IMPORT_LIMITS.rowsShown + 7;
    const emails = Array.from({ length: count }, (_, n) => `p${n}@example.test`);
    await t.db.insert(schema.users).values(emails.map((email) => ({ organisationId: org, email })));
    const lines = emails.map((email) => `${email},New name`);
    const answer = await check(['email,name', 'ada@example.test,', ...lines].join('\n'));
    expect(answer.counts).toMatchObject({ changed: count, existing: 1 });
    expect(answer.rows).toHaveLength(count);
    expect(answer.rowsLeftOut).toBe(1);
  });
});

describe('without the option', () => {
  const OFF = 'email,name,role\nada@example.test,Other,emperor\nnew@example.test,New,';

  it('leaves everyone who is here as they are, and offers no key', async () => {
    const res = await send('/people/import/check', OFF);
    const { counts, changesKey } = ImportCheckResponse.parse(res.body);
    expect(counts).toEqual({ new: 1, changed: 0, existing: 1, refused: 0 });
    expect(changesKey).toBeUndefined();

    const done = await send('/people/import', OFF);

    expect(done.body).toEqual({ added: 1, changed: 0, existing: 1, skipped: 0 });
    expect((await personOf(ada)).displayName).toBe('Ada');
    const imported = (await recordsOf()).find(({ action }) => action === 'person.imported');
    expect(imported?.details).toEqual({ added: '1', existing: '1' });
  });
});

describe('with the option', () => {
  it('shows and saves exactly one new, one changed and one equal person', async () => {
    await seedPerson(t.db, org, { email: 'same@example.test', displayName: 'Same' });
    const file = [
      'email,name',
      'new@example.test,New',
      'ada@example.test,Ada Lovelace',
      'same@example.test,Same',
    ].join('\n');
    const { counts, changesKey } = await check(file);
    expect(counts).toEqual({ new: 1, changed: 1, existing: 1, refused: 0 });

    const res = await importSeen(file, changesKey);

    expect(res.body).toEqual({ added: 1, changed: 1, existing: 1, skipped: 0 });
    const names = (await t.db.select().from(schema.users))
      .filter((row) => row.organisationId === org && row.email !== admin.email)
      .map((row) => row.displayName);
    expect(names.sort()).toEqual(['Ada Lovelace', 'New', 'Same']);
  });

  it('changes no role for a caller without roles.manage, and nothing else of that line', async () => {
    const caller: Principal = { ...admin, roles: ['manager'], permissions: ['people.manage'] };
    const line = await lineOf('email,name,role\nada@example.test,Other,Manager', caller);
    expect(line).toMatchObject({ outcome: 'refused', reason: 'role_not_allowed' });
    const res = await importNow('email,role\nada@example.test,Manager', caller);
    expect(res.status).toBe(409);
    expect(await roleRows(t, ada)).toEqual([]);
  });

  it.each([
    ['the same role', ',Manager', ',Manager'],
    ['two teams', 'Sales,', 'Support,'],
  ])('takes a person once, by their email or their name in a sync, with %s', async (...asked) => {
    const [, first, later] = asked;
    await seedUnit(t.db, org, { name: 'Sales' });
    await seedUnit(t.db, org, { name: 'Support' });
    await t.db
      .update(schema.users)
      .set({ scimUserName: 'Ada.Login@example.test' })
      .where(eq(schema.users.id, ada));
    const file = [
      'email,team,role',
      `ada.login@example.test,${first}`,
      `ada@example.test,${later}`,
    ].join('\n');

    const { counts, rows, changesKey } = await check(file);
    expect(counts).toEqual({ new: 0, changed: 1, existing: 0, refused: 1 });
    expect(rows[0]).toMatchObject({ line: 3, outcome: 'refused', reason: 'duplicate' });

    const res = await importSeen(file, changesKey, '&skipRefused=true');
    expect(res.body).toEqual({ added: 0, changed: 1, existing: 0, skipped: 1 });
    expect((await teamsOf(ada)).length + (await roleRows(t, ada)).length).toBe(1);
  });

  it('needs no key: a script then gets the changes of that moment', async () => {
    const res = await importNow('email,name\nada@example.test,Ada Lovelace');
    expect(res.body).toEqual({ added: 0, changed: 1, existing: 0, skipped: 0 });
    expect((await personOf(ada)).displayName).toBe('Ada Lovelace');
  });
});

describe('importing what the check showed', () => {
  const FILE = [
    'email,name,team,role',
    'ADA@example.test,Ada Lovelace,Sales,Manager',
    'new@example.test,New,,',
    'nobody',
  ].join('\n');

  it('changes and adds, says how many, and does nothing the second time', async () => {
    const unitId = await seedUnit(t.db, org, { name: 'Sales' });
    const { changesKey } = await check(FILE);

    const res = await importSeen(FILE, changesKey, '&skipRefused=true');

    expect(res.status).toBe(200);
    const counts = { added: 1, changed: 1, existing: 0, skipped: 1 };
    expect(ImportResponse.parse(res.body)).toEqual(counts);
    expect(await personOf(ada)).toMatchObject({
      displayName: 'Ada Lovelace',
      email: 'ada@example.test',
    });
    expect(await roleRows(t, ada)).toEqual([{ role: 'manager', source: 'manual' }]);
    const records = await recordsOf();
    expect(records.find((row) => row.action === 'person.imported')?.details).toEqual({
      added: '1',
      updated: '1',
      existing: '0',
    });
    expect(
      records
        .filter((row) => row.targetId === ada)
        .map((row) => row.action)
        .sort(),
    ).toEqual(['person.updated', 'role.given', 'unit.member_added']);
    expect(records.find((row) => row.action === 'unit.member_added')?.details).toEqual({ unitId });

    // Pressed twice, or sent again: the key is of changes that are made by now.
    for (const key of [changesKey, (await check(FILE)).changesKey]) {
      const again = await importSeen(FILE, key, '&skipRefused=true');
      expect(again.body).toEqual({ added: 0, changed: 0, existing: 2, skipped: 1 });
    }
    expect(await recordsOf()).toHaveLength(records.length);
  });

  it('does nothing at all when someone was changed since the check', async () => {
    await seedUnit(t.db, org, { name: 'Sales' });
    const { changesKey } = await check(FILE);
    await as(t, admin).patch(`/people/${ada}`).send({ displayName: 'By hand' });

    const res = await importSeen(FILE, changesKey, '&skipRefused=true');

    expect(res.status).toBe(409);
    const { error } = ErrorBody.parse(res.body);
    expect(error).toMatchObject({ code: 'conflict', details: [{ path: 'file.changed_since' }] });
    expect((await personOf(ada)).displayName).toBe('By hand');
    expect(await roleRows(t, ada)).toEqual([]);
    const people = await t.db.select().from(schema.users);
    expect(people.filter((row) => row.organisationId === org)).toHaveLength(2);
  });

  it('does not take the key of another file', async () => {
    const { changesKey } = await check('email,name\nada@example.test,One');
    const res = await importSeen('email,name\nada@example.test,Two', changesKey);
    expect(res.status).toBe(409);
    expect((await personOf(ada)).displayName).toBe('Ada');
  });

  it('takes no key that is not one', async () => {
    expect((await importSeen('email\nada@example.test', 'yes')).status).toBe(400);
  });

  it('changes nobody of another organisation with the same email', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = await seedPerson(t.db, other, { email: 'ada@example.test', displayName: 'T' });
    const file = 'email,name\nada@example.test,Ada Lovelace';
    await importSeen(file, (await check(file)).changesKey);
    expect((await personOf(ada)).displayName).toBe('Ada Lovelace');
    expect((await personOf(theirs)).displayName).toBe('T');
  });
});
