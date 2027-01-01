import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, giveRoleRow, policy, roleRows, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { hashOf } from '../../__tests__/scorm-seeds.js';
import { countWrongCode, guessedTooOften } from '../../company-sign-up-guesses.js';
import { type PeopleActor } from '../../people/types.js';
import {
  companyJoinRequests,
  companySignUpWrongCodes,
  organisations,
  signInServices,
  users,
} from '../../schema.js';
import { joinableCompany } from '../joinable.js';
import { checkJoinRequest, needsLongCode, saveJoinRequest } from '../request.js';
import { readRegistration, saveRegistration } from '../settings.js';
import { declineJoinRequest, endJoinRequest, findWaiting, listWaiting } from '../waiting.js';

const RULES = policy('people');
const DAY = 24 * 60 * 60 * 1000;
const MINUTES = 15 * 60 * 1000;
const RIGHT = 'right';
let t: OpenTestDb;
let admin: PeopleActor;
let org: string;
let domain: string;
let email: string;
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
  serial += 1;
  domain = `school-${serial}.example`;
  email = `lea@${domain}`;
  const own = { email: `admin@${domain}` };
  await t.db.update(users).set(own).where(eq(users.id, admin.id));
});

const save = (changes: object = {}) =>
  saveRegistration(t.db, admin, RULES, {
    ...{ enabled: true, needsApproval: false, domains: [domain], revision: 0 },
    ...changes,
  });
const mayJoin = (address = email) => joinableCompany(t.db, { organisationId: org }, address);

async function ask(address = email, lifetimeMs = MINUTES): Promise<string> {
  const id = randomUUID();
  const request = { id, organisationId: org, email: address, codeHash: RIGHT, lifetimeMs };
  await saveJoinRequest(t.db, request);
  return id;
}

function check(id: string, code = RIGHT, maxTries = 5) {
  const now = new Date();
  const link = {
    ...{ tokenHash: hashOf(randomUUID()), now, minGapMs: 0 },
    expiresAt: new Date(now.getTime() + 7 * DAY),
  };
  const attempt = { id, maxTries, waitMs: 30 * DAY, link };
  return checkJoinRequest(t.db, attempt, (hash) => hash === code);
}
const people = (address = email) =>
  t.db
    .select()
    .from(users)
    .where(and(eq(users.organisationId, org), eq(users.email, address)));

describe('the setting', () => {
  it('is off, asks for an approval and has no domain until an admin chooses', async () => {
    const nothing = { enabled: false, needsApproval: true, domains: [], revision: 0 };
    expect(await readRegistration(t.db, org)).toEqual(nothing);
    expect(await mayJoin()).toBeUndefined();
  });

  it('is saved for this company only, with a record of what changed', async () => {
    const other = await seedOrganisation(t.db);
    expect(await save()).toMatchObject({ ok: true, registration: { revision: 1 } });
    expect((await readRegistration(t.db, other)).enabled).toBe(false);
    expect(await auditAbout(t.db, org)).toMatchObject([
      {
        action: 'organisation.registration_changed',
        actorId: admin.id,
        details: { changed: ['registration', 'approval', 'domains'] },
      },
    ]);
  });

  it('keeps the approval on with a domain that is not the one of the admin', async () => {
    const both = { domains: [domain, 'another.example'] };
    expect(await save(both)).toMatchObject({ registration: { needsApproval: true } });
    expect((await readRegistration(t.db, org)).needsApproval).toBe(true);
    expect(await save({ revision: 1 })).toMatchObject({ registration: { needsApproval: false } });
  });

  it('is not saved from an older page, or by somebody who may not', async () => {
    await save();
    expect(await save({ enabled: false })).toEqual({ ok: false, refused: 'changed' });
    const author = await seedActor(t.db, org, 'author');
    const wanted = { enabled: false, needsApproval: false, domains: [], revision: 1 };
    const refused = { ok: false, refused: 'not_allowed' };
    expect(await saveRegistration(t.db, author, RULES, wanted)).toEqual(refused);
    expect((await readRegistration(t.db, org)).enabled).toBe(true);
  });

  it('stays off where the company has its own sign-in, and can be turned off there', async () => {
    await save();
    await t.db.insert(signInServices).values({ alias: `sso-${org}`, organisationId: org });
    expect(await mayJoin()).toBeUndefined();
    const again = { revision: 1, needsApproval: true };
    expect(await save(again)).toEqual({ ok: false, refused: 'own_sign_in' });
    expect(await save({ revision: 1, enabled: false })).toMatchObject({ ok: true });
  });
});

describe('who may join', () => {
  it('is an address at exactly one of the domains', async () => {
    await save();
    expect(await mayJoin(email.toUpperCase())).toMatchObject({ organisationId: org });
    for (const other of [`lea@team.${domain}`, `lea@not${domain}`, `${email}.other.example`]) {
      expect(await mayJoin(other), other).toBeUndefined();
    }
  });

  it('is nobody in a closed company', async () => {
    await save();
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    expect(await mayJoin()).toBeUndefined();
  });

  it('is not who is in it, was turned off, or was invited with a role', async () => {
    await save();
    await seedPerson(t.db, org, { email: `in@${domain}`, status: 'active', externalId: email });
    const gone = { status: 'deactivated', deactivatedAt: new Date() } as const;
    await seedPerson(t.db, org, { email: `off@${domain}`, ...gone });
    const boss = await seedPerson(t.db, org, { email: `boss@${domain}`, status: 'invited' });
    await giveRoleRow(t.db, org, boss, 'admin');
    for (const name of ['in', 'off', 'boss']) {
      expect(await mayJoin(`${name}@${domain}`), name).toBeUndefined();
    }
  });
});

describe('a right code', () => {
  it('makes a person without any role, once, with a record', async () => {
    await save();
    const id = await ask();
    const joined = await check(id);
    const [person] = await people();
    expect(joined).toEqual({ kind: 'link', personId: person.id, organisationId: org });
    expect(person).toMatchObject({ status: 'invited', externalId: null });
    expect(await roleRows(t.db, person.id)).toEqual([]);
    const actions = (await auditAbout(t.db, person.id)).map((event) => event.action);
    expect(actions).toContain('person.joined');
    expect(await check(id)).toBeUndefined();
  });

  it('gives somebody who did not finish a new link, and no second person', async () => {
    await save();
    await check(await ask());
    const again = await check(await ask());
    expect(again).toMatchObject({ kind: 'link' });
    expect(await people()).toHaveLength(1);
  });

  it('does nothing when it was turned off, or the domain was taken out, since the mail', async () => {
    await save();
    const id = await ask();
    await save({ revision: 1, domains: ['another.example'] });
    expect(await check(id)).toBeUndefined();
    const second = await ask();
    await save({ revision: 2, enabled: false });
    expect(await check(second)).toBeUndefined();
    expect(await people()).toEqual([]);
  });
});

describe('a wrong code', () => {
  it('makes nobody, and ends the request after so many tries', async () => {
    await save();
    const id = await ask();
    for (let tries = 0; tries < 2; tries += 1) {
      expect(await check(id, 'wrong', 2)).toBeUndefined();
    }
    expect(await check(id, RIGHT, 2)).toBeUndefined();
    expect(await people()).toEqual([]);
  });

  const typeWrong = async (codes: number) => {
    for (let code = 0; code < codes; code += 1) {
      const id = await ask();
      for (let tries = 0; tries < 5; tries += 1) {
        await check(id, 'wrong');
      }
    }
  };

  it('makes the next codes for this address longer after five', async () => {
    await save();
    expect(await needsLongCode(t.db, email)).toBe(false);
    await typeWrong(1);
    expect(await needsLongCode(t.db, email.toUpperCase())).toBe(true);
    expect(await needsLongCode(t.db, `ben@${domain}`)).toBe(false);
  });

  it('never stops a right one, from before or after', async () => {
    await save();
    const before = await ask();
    await typeWrong(4);
    expect(await check(before)).toMatchObject({ kind: 'link' });
    expect(await check(await ask())).toMatchObject({ kind: 'link' });
  });

  it('is counted apart from those of a company that signs up', async () => {
    await t.db.transaction(async (tx) => {
      for (let tries = 0; tries < 10; tries += 1) {
        await countWrongCode(tx, email);
      }
    });
    expect(await needsLongCode(t.db, email)).toBe(false);
    await save();
    const other = `ben@${domain}`;
    for (let codes = 0; codes < 2; codes += 1) {
      const id = await ask(other);
      for (let tries = 0; tries < 5; tries += 1) {
        await check(id, 'wrong');
      }
    }
    expect(await t.db.transaction((tx) => guessedTooOften(tx, other))).toBe(false);
  });

  it('is counted for an unknown id too', async () => {
    const count = () => t.db.$count(companySignUpWrongCodes);
    const before = await count();
    expect(await check(randomUUID())).toBeUndefined();
    expect(await count()).toBe(before + 1);
  });

  it('is what one that ran out is, too', async () => {
    await save();
    expect(await check(await ask(email, -1))).toBeUndefined();
  });
});

describe('where an admin approves each person', () => {
  const wait = async (address = email) => {
    const id = await ask(address);
    expect(await check(id)).toEqual({ kind: 'waiting', organisationId: org });
    return id;
  };

  it('puts them on the list, once, and makes nobody', async () => {
    await save({ needsApproval: true });
    // A request without its code shows nobody.
    await ask(`ben@${domain}`);
    await wait();
    const newest = await wait();
    const { items, total } = await listWaiting(t.db, org, 10);
    expect({ total, items }).toMatchObject({ total: 1, items: [{ id: newest, email }] });
    expect(await people()).toEqual([]);
  });

  it('shows the longest wait first, and counts those it does not show', async () => {
    await save({ needsApproval: true });
    const first = await wait();
    await wait(`ben@${domain}`);
    const { items, total } = await listWaiting(t.db, org, 1);
    expect([items.map(({ id }) => id), total]).toEqual([[first], 2]);
  });

  it('keeps the list of one company from another', async () => {
    await save({ needsApproval: true });
    const id = await wait();
    const other = await seedOrganisation(t.db);
    const stranger = await seedActor(t.db, other, 'it_admin');
    expect(await listWaiting(t.db, other, 10)).toEqual({ items: [], total: 0 });
    expect(await findWaiting(t.db, other, id)).toBeUndefined();
    await endJoinRequest(t.db, other, id);
    expect(await declineJoinRequest(t.db, stranger, RULES, id)).toBe('not_found');
    expect(await findWaiting(t.db, org, id)).toMatchObject({ email });
  });

  it('takes a declined one off the list, with a record, for who may', async () => {
    await save({ needsApproval: true });
    const id = await wait();
    const author = await seedActor(t.db, org, 'author');
    expect(await declineJoinRequest(t.db, author, RULES, id)).toBe('not_allowed');
    expect(await declineJoinRequest(t.db, admin, RULES, id)).toBe('declined');
    expect(await declineJoinRequest(t.db, admin, RULES, id)).toBe('not_found');
    const actions = (await auditAbout(t.db, org)).map((event) => event.action);
    expect(actions).toContain('organisation.registration_declined');
  });

  it('forgets who waited too long', async () => {
    await save({ needsApproval: true });
    const id = await wait();
    await t.db
      .update(companyJoinRequests)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(companyJoinRequests.id, id));
    expect((await listWaiting(t.db, org, 10)).total).toBe(0);
    await ask();
    const left = await t.db
      .select()
      .from(companyJoinRequests)
      .where(eq(companyJoinRequests.id, id));
    expect(left).toEqual([]);
  });
});
