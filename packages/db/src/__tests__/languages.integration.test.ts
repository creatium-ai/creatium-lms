import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CompanyClosedError } from '../company-access.js';
import { findLanguages, saveCompanyLanguage, saveOwnLanguage } from '../languages.js';
import { auditEvents, organisations, users } from '../schema.js';
import { policy, seedActor } from './people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

const rules = policy('people');
type Actor = Awaited<ReturnType<typeof seedActor>>;

let t: OpenTestDb;
let org: string;
let admin: Actor;
let learner: Actor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  [admin, learner] = [
    await seedActor(t.db, org, 'it_admin'),
    await seedActor(t.db, org, 'manager'),
  ];
});

const saved = () =>
  t.db
    .select({ details: auditEvents.details, actorId: auditEvents.actorId })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.organisationId, org),
        eq(auditEvents.action, 'organisation.language_changed'),
      ),
    );
const close = () =>
  t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));

describe('a language of their own', () => {
  it('is none until the person chooses one, and can be taken back', async () => {
    expect(await findLanguages(t.db, learner)).toEqual({ own: null, company: null });
    await saveOwnLanguage(t.db, learner, 'es');
    expect(await findLanguages(t.db, learner)).toEqual({ own: 'es', company: null });
    expect(await findLanguages(t.db, admin)).toEqual({ own: null, company: null });
    await saveOwnLanguage(t.db, learner, null);
    expect(await findLanguages(t.db, learner)).toEqual({ own: null, company: null });
  });

  it('leaves the time of the last change of the person as it was', async () => {
    const changedAt = async () => {
      const [row] = await t.db.select().from(users).where(eq(users.id, learner.id));
      return row.updatedAt;
    };
    const before = await changedAt();
    await saveOwnLanguage(t.db, learner, 'es');
    expect(await changedAt()).toEqual(before);
  });

  it('belongs to one company', async () => {
    const elsewhere = { id: learner.id, organisationId: await seedOrganisation(t.db) };
    await saveOwnLanguage(t.db, elsewhere, 'es');
    expect(await findLanguages(t.db, elsewhere)).toBeUndefined();
    expect(await findLanguages(t.db, learner)).toMatchObject({ own: null });
  });

  it('cannot change in a company that is closed', async () => {
    await close();
    await expect(saveOwnLanguage(t.db, learner, 'es')).rejects.toThrow(CompanyClosedError);
    expect(await findLanguages(t.db, learner)).toMatchObject({ own: null });
  });
});

describe('the language of the company', () => {
  it('is for everyone in it, and the log says each change once', async () => {
    expect(await saveCompanyLanguage(t.db, admin, rules, 'es')).toBe(true);
    expect(await saveCompanyLanguage(t.db, admin, rules, 'es')).toBe(true);
    expect(await findLanguages(t.db, learner)).toEqual({ own: null, company: 'es' });
    expect(await saved()).toEqual([{ details: { language: 'es' }, actorId: admin.id }]);
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'manager');
    expect(await findLanguages(t.db, other)).toMatchObject({ company: null });
  });

  it('is changed only by somebody who may when it is saved', async () => {
    expect(await saveCompanyLanguage(t.db, learner, rules, 'es')).toBe(false);
    expect(await findLanguages(t.db, learner)).toMatchObject({ company: null });
    expect(await saved()).toEqual([]);
  });
});
