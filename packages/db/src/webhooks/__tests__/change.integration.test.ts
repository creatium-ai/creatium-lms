import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import {
  asWritten,
  constraintOf,
  openTestDb,
  seedOrganisation,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { auditEvents, organisations, webhookEndpoints } from '../../schema.js';
import { addWebhook, changeWebhook, removeWebhook, renewWebhookSecret } from '../change.js';
import { allWebhooks, findWebhook, listWebhooks, resealWebhook } from '../read.js';
import { type WebhookRow } from '../types.js';
import { LIMIT, madeWebhook, newWebhook, RULES, URL_ONE } from './seeds.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MOVED = {
  url: 'https://other.example.test:8443/two',
  sealedSecret: 'sealed-for-two',
  sealedWith: 'a-key',
  oldSealedSecret: null,
  oldSealedWith: null,
  oldSecretUntil: null,
};

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;
let stranger: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
  stranger = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});
afterAll(() => t.close());

const change = (
  { id, revision }: WebhookRow,
  changes: Parameters<typeof changeWebhook>[4],
  by = admin,
) => changeWebhook(t.db, by, RULES, { id, revision }, changes);
const renew = ({ id, revision }: WebhookRow, sealedSecret: string, by = admin) =>
  renewWebhookSecret(t.db, by, RULES, { id, revision }, { sealedSecret, sealedWith: 'a-key' });
const recordsOf = async (targetId: string) =>
  t.db
    .select({ action: auditEvents.action, details: auditEvents.details })
    .from(auditEvents)
    .where(eq(auditEvents.targetId, targetId))
    .orderBy(asWritten);
const refused = (reason: string) => ({ ok: false, refused: reason });

describe('adding an address', () => {
  it('starts on, without names, and records only the host', async () => {
    const { id, ...made } = await madeWebhook(t.db, admin);
    expect(made).toMatchObject({
      organisationId: org,
      url: URL_ONE,
      events: ['course.completed'],
      withNameAndEmail: false,
      isOn: true,
      oldSealedSecret: null,
      oldSecretUntil: null,
      revision: 0,
    });
    expect(await recordsOf(id)).toEqual([
      {
        action: 'webhook.added',
        details: { webhookHost: 'hooks.example.test', nameAndEmail: 'off' },
      },
    ]);
  });

  it('refuses one more than a company may have, and counts each company alone', async () => {
    for (let count = 0; count < LIMIT; count += 1) {
      await madeWebhook(t.db, admin);
    }
    expect(await addWebhook(t.db, admin, RULES, newWebhook())).toEqual(refused('too_many'));
    expect(await listWebhooks(t.db, org)).toHaveLength(LIMIT);
    await madeWebhook(t.db, stranger);
  });
});

describe('changing one', () => {
  it('writes what differs, and names it in the log', async () => {
    const before = await madeWebhook(t.db, admin);
    const after = await change(before, {
      moved: MOVED,
      events: ['course.assigned', 'course.completed'],
      withNameAndEmail: true,
      isOn: false,
    });
    const columns = { ...MOVED, withNameAndEmail: true, isOn: false, revision: 1 };
    expect(after).toMatchObject({ ok: true, webhook: columns });
    expect((await recordsOf(before.id)).at(-1)).toEqual({
      action: 'webhook.changed',
      details: {
        changed: ['address', 'events', 'nameAndEmail', 'sending'],
        webhookHost: 'other.example.test:8443',
        previousWebhookHost: 'hooks.example.test',
        nameAndEmail: 'on',
        sending: 'off',
      },
    });
  });

  it('is no change when everything is as it was, in whatever order', async () => {
    const events = ['course.completed', 'course.assigned'] as const;
    const before = await madeWebhook(t.db, admin, { events: [...events] });
    const again = { events: [...events].reverse(), withNameAndEmail: false, isOn: true };
    expect(await change(before, again)).toEqual({ ok: true, webhook: before });
    expect(await recordsOf(before.id)).toHaveLength(1);
  });

  it('refuses a change, and a new secret, made from an older one', async () => {
    const before = await madeWebhook(t.db, admin);
    await change(before, { isOn: false });
    expect(await change(before, { isOn: true })).toEqual(refused('changed'));
    expect(await renew(before, 'sealed-late')).toEqual(refused('changed'));
    expect(await findWebhook(t.db, org, before.id)).toMatchObject({
      isOn: false,
      sealedSecret: 'sealed-first',
      revision: 1,
    });
  });
});

describe('a new secret', () => {
  it('keeps the one before it for a day, and only that one', async () => {
    const before = await madeWebhook(t.db, admin);
    const second = await renew(before, 'sealed-second');
    if (!second.ok) {
      throw new Error(second.refused);
    }
    expect(second.webhook).toMatchObject({
      sealedSecret: 'sealed-second',
      oldSealedSecret: 'sealed-first',
      oldSealedWith: 'a-key',
      revision: 1,
    });
    const left = (second.webhook.oldSecretUntil?.getTime() ?? 0) - Date.now();
    expect(Math.abs(left - DAY_MS)).toBeLessThan(60_000);
    expect(await renew(second.webhook, 'sealed-third')).toMatchObject({
      webhook: { sealedSecret: 'sealed-third', oldSealedSecret: 'sealed-second', revision: 2 },
    });
    expect((await recordsOf(before.id)).at(-1)).toEqual({
      action: 'webhook.secret_renewed',
      details: { webhookHost: 'hooks.example.test' },
    });
  });
});

describe('removing one', () => {
  it('leaves the record, with the host', async () => {
    const { id } = await madeWebhook(t.db, admin);
    expect(await removeWebhook(t.db, admin, RULES, id)).toMatchObject({ ok: true });
    expect(await findWebhook(t.db, org, id)).toBeUndefined();
    expect(await removeWebhook(t.db, admin, RULES, id)).toEqual(refused('not_found'));
    expect((await recordsOf(id)).map(({ action }) => action)).toEqual([
      'webhook.added',
      'webhook.removed',
    ]);
  });
});

describe('who may', () => {
  it('never finds or changes one of another company', async () => {
    const theirs = await madeWebhook(t.db, admin);
    const { id } = theirs;
    expect(await listWebhooks(t.db, stranger.organisationId)).not.toContainEqual(
      expect.objectContaining({ id }),
    );
    expect(await findWebhook(t.db, stranger.organisationId, id)).toBeUndefined();
    expect(await change(theirs, { isOn: false }, stranger)).toEqual(refused('not_found'));
    expect(await renew(theirs, 'sealed-other', stranger)).toEqual(refused('not_found'));
    expect(await removeWebhook(t.db, stranger, RULES, id)).toEqual(refused('not_found'));
    expect(await findWebhook(t.db, org, id)).toEqual(theirs);
    expect(await recordsOf(id)).toHaveLength(1);
  });

  it('refuses whoever lost the role since they signed in', async () => {
    const made = await madeWebhook(t.db, admin);
    const author = await seedActor(t.db, org, 'author');
    const notAllowed = refused('not_allowed');
    expect(await addWebhook(t.db, author, RULES, newWebhook())).toEqual(notAllowed);
    expect(await change(made, { isOn: false }, author)).toEqual(notAllowed);
    expect(await renew(made, 'sealed-other', author)).toEqual(notAllowed);
    expect(await removeWebhook(t.db, author, RULES, made.id)).toEqual(notAllowed);
    expect(await findWebhook(t.db, org, made.id)).toEqual(made);
  });
});

describe('sealing again', () => {
  const sealed = { ...MOVED, sealedSecret: 'sealed-again', sealedWith: 'new-key' };

  it('is no change that anybody sees, and never undoes a newer secret', async () => {
    const before = await madeWebhook(t.db, admin);
    await resealWebhook(t.db, before, sealed);
    const after = await findWebhook(t.db, org, before.id);
    expect(after).toEqual({ ...before, sealedSecret: 'sealed-again', sealedWith: 'new-key' });
    await resealWebhook(t.db, before, { ...sealed, sealedSecret: 'sealed-too-late' });
    expect(await findWebhook(t.db, org, before.id)).toEqual(after);
  });

  it('leaves a closed company as it is', async () => {
    const { id } = await madeWebhook(t.db, admin);
    const found = async () => (await allWebhooks(t.db)).some((row) => row.id === id);
    expect(await found()).toBe(true);
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    expect(await found()).toBe(false);
  });
});

describe('the table itself', () => {
  it.each([
    ['webhook_endpoints_url', { url: 'ftp://hooks.example.test/' }],
    ['webhook_endpoints_no_login', { url: 'https://user:pass@hooks.example.test/' }],
    ['webhook_endpoints_events', { events: [] }],
    ['webhook_endpoints_old_secret', { oldSealedSecret: 'sealed-old' }],
  ])('refuses what %s is for', async (constraint, wrong) => {
    const { limit: _limit, ...row } = newWebhook();
    const values = { ...row, organisationId: org, ...wrong };
    expect(await constraintOf(t.db.insert(webhookEndpoints).values(values))).toBe(constraint);
  });

  it('takes an @ that is no login', async () => {
    await madeWebhook(t.db, admin, { url: 'https://hooks.example.test/@team?to=a@b' });
  });
});
