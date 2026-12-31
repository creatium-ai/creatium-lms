import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  findMailSettings,
  removeMailSettings,
  resealMailPassword,
  saveMailSettings,
  singleOrganisation,
  storedDetails,
  takeMailTest,
  type MailSettingsInput,
  type PeopleActor,
} from '../index.js';
import { CompanyClosedError } from '../company-access.js';
import {
  mailSettings,
  mailTestAttempts,
  organisations,
  roleAssignments,
  users,
} from '../schema.js';
import { auditAbout, policy, seedActor } from './people.js';
import { openTestDb, seedOrganisation, sqlStateOf, SQLSTATE, type OpenTestDb } from './test-db.js';

const input: MailSettingsInput = {
  host: 'smtp.example.test',
  port: 465,
  secure: true,
  username: 'delivery',
  sealedPassword: 'sealed-once',
  sealedWith: 'k1',
  fromName: 'Learning',
  fromAddress: 'courses@example.test',
};
const access = policy('roles');
let t: OpenTestDb;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(organisations);
  await t.db.delete(mailSettings);
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});

const save = (overrides: Partial<MailSettingsInput> = {}, actor = admin) =>
  saveMailSettings(t.db, actor, access, { ...input, ...overrides });
const remove = () => removeMailSettings(t.db, admin, access);

describe('the install mail server', () => {
  it('updates the one row and records the person who last saved it', async () => {
    expect(await findMailSettings(t.db)).toBeUndefined();
    expect(await save()).toMatchObject({
      ...input,
      updatedBy: admin.id,
      updatedAt: expect.any(Date),
    });
    const other = await seedActor(t.db, admin.organisationId, 'it_admin');
    const relay = { username: '', sealedPassword: null, sealedWith: null, port: 25, secure: false };
    const saved = await save(relay, other);
    expect(saved).toMatchObject({ ...input, ...relay, updatedBy: other.id });
    expect(await findMailSettings(t.db)).toEqual(saved);
    expect(await t.db.select().from(mailSettings)).toEqual([saved]);
    await t.db.delete(users).where(eq(users.id, other.id));
    expect(await findMailSettings(t.db)).toMatchObject({ ...relay, updatedBy: null });
  });

  it('removes the override idempotently and audits only the host and sender', async () => {
    await save();
    expect(await remove()).toBe('done');
    expect(await findMailSettings(t.db)).toBeUndefined();
    expect(await remove()).toBe('done');
    const details = { host: 'smtp.example.test', sender: 'courses@example.test' };
    const events = await auditAbout(t.db, admin.organisationId);
    expect(
      events
        .map(({ action, details }) => ({ action, details }))
        .sort((a, b) => a.action.localeCompare(b.action)),
    ).toEqual([
      { action: 'mail_settings.removed', details },
      { action: 'mail_settings.saved', details },
    ]);
    for (const { action } of events) {
      expect(storedDetails(action, { ...input, ...details })).toEqual(details);
    }
  });

  it('cannot restore a password that another admin replaced or removed during an edit', async () => {
    await save();
    const stale = () => saveMailSettings(t.db, admin, access, input, { previous: 'sealed-once' });
    await save({ sealedPassword: 'replacement' });
    expect(await stale()).toBe('changed_meanwhile');
    expect(await findMailSettings(t.db)).toMatchObject({ sealedPassword: 'replacement' });
    await remove();
    expect(await stale()).toBe('changed_meanwhile');
    expect(await findMailSettings(t.db)).toBeUndefined();
    expect(await auditAbout(t.db, admin.organisationId)).toHaveLength(3);
  });

  it('refuses both changes when the admin has lost access', async () => {
    await save();
    await t.db.delete(roleAssignments).where(eq(roleAssignments.userId, admin.id));
    expect(await save({ port: 25 })).toBe('not_allowed');
    expect(await remove()).toBe('not_allowed');
    expect(await findMailSettings(t.db)).toMatchObject(input);
    expect(await auditAbout(t.db, admin.organisationId)).toHaveLength(1);
  });

  it('refuses both changes once the company is closed', async () => {
    await save();
    const own = eq(organisations.id, admin.organisationId);
    await t.db.update(organisations).set({ closedAt: new Date() }).where(own);
    await expect(save({ port: 25 })).rejects.toThrow(CompanyClosedError);
    await expect(remove()).rejects.toThrow(CompanyClosedError);
    expect(await findMailSettings(t.db)).toMatchObject(input);
    expect(await auditAbout(t.db, admin.organisationId)).toHaveLength(1);
  });

  it('counts closed organisations too and refuses changes on shared installations', async () => {
    expect(await singleOrganisation(t.db)).toBe(true);
    await save();
    const peer = await seedOrganisation(t.db);
    await t.db
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, peer));
    expect(await singleOrganisation(t.db)).toBe(false);
    expect(await save({ port: 25 })).toBe('not_allowed');
    expect(await remove()).toBe('not_allowed');
    expect(await findMailSettings(t.db)).toMatchObject(input);
    await t.db.delete(organisations);
    expect(await singleOrganisation(t.db)).toBe(false);
  });

  it('reseals only the current password and leaves the administrator and timestamp intact', async () => {
    const before = await save();
    if (typeof before === 'string') {
      throw new Error('Expected a saved password');
    }
    const next = { sealedKey: 'sealed-twice', sealedWith: 'k2' };
    await resealMailPassword(t.db, before, next);
    await resealMailPassword(t.db, before, { sealedKey: 'stale', sealedWith: 'k3' });
    expect(await findMailSettings(t.db)).toEqual({
      ...before,
      sealedPassword: 'sealed-twice',
      sealedWith: 'k2',
    });
    expect(await auditAbout(t.db, admin.organisationId)).toHaveLength(1);
  });
});

describe('settings saved as they are', () => {
  const again = (overrides: Partial<MailSettingsInput>, isSaved: boolean) =>
    saveMailSettings(t.db, admin, access, { ...input, ...overrides }, { isSaved: () => isSaved });
  const hosts = async () =>
    (await auditAbout(t.db, admin.organisationId)).map(({ details }) => details);

  it('are written once more, so that the mailer reads them, with no new record', async () => {
    await save();
    await t.db.update(mailSettings).set({ updatedAt: new Date(0) });

    const saved = await again({ sealedPassword: 'sealed-twice' }, true);

    expect(saved).toMatchObject({ sealedPassword: 'sealed-twice' });
    expect((await findMailSettings(t.db))?.updatedAt.getTime()).toBeGreaterThan(0);
    expect(await hosts()).toHaveLength(1);
  });

  it('leave a record at the next real change, and when it cannot be told', async () => {
    await save();
    await again({}, true);
    await again({ host: 'other.example.test' }, false);
    await again({ host: 'other.example.test' }, false);

    const sender = input.fromAddress;
    const other = { host: 'other.example.test', sender };
    expect(await hosts()).toEqual([{ host: input.host, sender }, other, other]);
  });
});

describe('settings that somebody else changed since they were seen', () => {
  const change = (seen: Date | null, overrides: Partial<MailSettingsInput> = {}, edit = {}) =>
    saveMailSettings(t.db, admin, access, { ...input, ...overrides }, { seen, ...edit });
  const savedAt = async () => (await findMailSettings(t.db))?.updatedAt ?? null;

  it('saves over what was seen, and nothing newer', async () => {
    const first = await change(null);
    expect(first).toMatchObject(input);
    const seen = await savedAt();
    expect(await change(seen, { port: 25 })).toMatchObject({ port: 25 });
    expect(await change(seen, { port: 587 })).toBe('changed_meanwhile');
    expect(await change(null, { port: 587 })).toBe('changed_meanwhile');
    expect(await findMailSettings(t.db)).toMatchObject({ port: 25 });
    expect(await auditAbout(t.db, admin.organisationId)).toHaveLength(2);
  });

  it('does not set up again what was removed', async () => {
    await save();
    const seen = await savedAt();
    await remove();
    expect(await change(seen)).toBe('changed_meanwhile');
    expect(await findMailSettings(t.db)).toBeUndefined();
  });

  it('takes the same save once more as saved, and writes nothing', async () => {
    const first = await change(null);
    const same = { isSaved: () => true };
    expect(await change(null, {}, same)).toEqual(first);
    expect(await change(null, {}, { isSaved: () => false })).toBe('changed_meanwhile');
    expect(await auditAbout(t.db, admin.organisationId)).toHaveLength(1);
  });

  it('removes only what was seen, and has nothing to do once it is gone', async () => {
    await save();
    const seen = await savedAt();
    await change(seen, { port: 25 });
    const removeSeen = (at: Date | null) => removeMailSettings(t.db, admin, access, at);
    expect(await removeSeen(seen)).toBe('changed_meanwhile');
    expect(await removeSeen(null)).toBe('changed_meanwhile');
    expect(await findMailSettings(t.db)).toMatchObject({ port: 25 });
    expect(await removeSeen(await savedAt())).toBe('done');
    expect(await removeSeen(seen)).toBe('done');
  });
});

describe('mail settings constraints', () => {
  it('cannot insert a second server even with another primary key', async () => {
    await t.db.insert(mailSettings).values(input);
    expect(await sqlStateOf(t.db.insert(mailSettings).values(input))).toBe(SQLSTATE.unique);
    const second = t.db.insert(mailSettings).values({ ...input, id: 2 });
    expect(await sqlStateOf(second)).toBe(SQLSTATE.check);
  });

  it.each([
    { port: 0 },
    { port: 65536 },
    { sealedWith: null },
    { sealedPassword: null },
    { username: '' },
  ])('rejects %o', async (change) => {
    const insert = t.db.insert(mailSettings).values({ ...input, ...change });
    expect(await sqlStateOf(insert)).toBe(SQLSTATE.check);
  });
});

describe('limiting test messages', () => {
  it('allows five attempts per person in a rolling fifteen-minute window', async () => {
    const take = () => takeMailTest(t.db, admin.id);
    for (let n = 0; n < 5; n++) {
      expect(await take()).toBe(true);
    }
    expect(await take()).toBe(false);
    const other = await seedActor(t.db, admin.organisationId, 'it_admin');
    expect(await takeMailTest(t.db, other.id)).toBe(true);
    expect(await t.db.select().from(mailTestAttempts)).toHaveLength(6);

    await t.db.delete(mailTestAttempts).where(eq(mailTestAttempts.userId, admin.id));
    await t.db.insert(mailTestAttempts).values(
      [16, 14, 10, 8, 1].map((minutes) => ({
        userId: admin.id,
        attemptedAt: sql`now() - ${minutes} * interval '1 minute'`,
      })),
    );
    expect(await take()).toBe(true);
    expect(await take()).toBe(false);
    expect(await t.db.select().from(mailTestAttempts)).toHaveLength(6);
  });

  it('forgets attempts when the person is deleted and refuses a missing user', async () => {
    expect(await takeMailTest(t.db, admin.id)).toBe(true);
    await t.db.delete(users).where(eq(users.id, admin.id));
    expect(await t.db.select().from(mailTestAttempts)).toEqual([]);
    expect(await takeMailTest(t.db, admin.id)).toBe(false);
  });
});
