import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CompanyClosedError } from '../company-access.js';
import { linkFirstSignIn } from '../first-sign-in.js';
import { hasSharedSignIn, lmsOfAccount } from '../my-lms.js';
import { organisations, roleAssignments, users } from '../schema.js';
import { findPersonBySubject, findPersonForSignIn } from '../sign-in.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  sqlStateOf,
  type OpenTestDb,
} from './test-db.js';

let t: OpenTestDb;
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const DAY = 86_400_000;
const subject = () => `account-${++serial}`;

/** One account that is a person in two organisations, the first one joined a day earlier. */
async function twoLms() {
  const externalId = subject();
  const [first, second] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  const join = (org: string, daysAgo: number) =>
    seedPerson(t.db, org, {
      externalId,
      email: `${externalId}@example.test`,
      status: 'active',
      linkedAt: new Date(Date.now() - daysAgo * DAY),
    });
  // Written the other way round, so the order of the rows is not what decides.
  const inSecond = await join(second, 1);
  const inFirst = await join(first, 2);
  return { externalId, first, second, inFirst, inSecond };
}

const close = (org: string) =>
  t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
const deactivate = (id: string) =>
  t.db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, id));

describe('one account in several organisations', () => {
  it('is one person at most in each of them', async () => {
    const { externalId, first } = await twoLms();
    expect(await sqlStateOf(seedPerson(t.db, first, { externalId }))).toBe('23505');
  });

  it('opens the one asked for, and never one it does not belong to', async () => {
    const { externalId, first, second, inFirst, inSecond } = await twoLms();
    const stranger = await seedOrganisation(t.db);
    const open = (opened?: string) => findPersonForSignIn(t.db, externalId, [], { opened });

    expect(await open(second)).toMatchObject({ id: inSecond, organisationId: second });
    expect(await open(first)).toMatchObject({ id: inFirst, organisationId: first });
    expect(await open(stranger)).toMatchObject({ id: inFirst });
    expect(await open('not an id')).toMatchObject({ id: inFirst });
    expect(await open()).toMatchObject({ id: inFirst, elsewhere: true });
  });

  it('falls back to one it may use when the one asked for is closed or refuses the person', async () => {
    const one = await twoLms();
    await deactivate(one.inSecond);
    const person = await findPersonForSignIn(t.db, one.externalId, [], { opened: one.second });
    expect(person).toMatchObject({ id: one.inFirst });
    expect(person).not.toHaveProperty('elsewhere');

    const two = await twoLms();
    await close(two.first);
    expect(
      await findPersonForSignIn(t.db, two.externalId, [], { opened: two.first }),
    ).toMatchObject({ id: two.inSecond });
  });

  it('keeps a token without a browser on the first one, whatever became of it', async () => {
    const one = await twoLms();
    expect(await findPersonBySubject(t.db, one.externalId)).toMatchObject({ id: one.inFirst });
    await deactivate(one.inFirst);
    expect(await findPersonBySubject(t.db, one.externalId)).toMatchObject({
      id: one.inFirst,
      status: 'deactivated',
    });

    const two = await twoLms();
    await close(two.first);
    await expect(findPersonBySubject(t.db, two.externalId)).rejects.toThrow(CompanyClosedError);
  });

  it('counts a person from before links were dated as the first', async () => {
    const one = await twoLms();
    await t.db.update(users).set({ linkedAt: null }).where(eq(users.id, one.inSecond));
    expect(await findPersonBySubject(t.db, one.externalId)).toMatchObject({ id: one.inSecond });
  });

  it('gives each person only the roles of their own organisation', async () => {
    const { externalId, first, second, inSecond } = await twoLms();
    await t.db
      .insert(roleAssignments)
      .values({ organisationId: second, userId: inSecond, role: 'it_admin' });

    const roles = async (opened: string) =>
      (await findPersonForSignIn(t.db, externalId, [], { opened }))?.roles;
    expect(await roles(first)).toEqual([]);
    expect(await roles(second)).toEqual(['it_admin']);
  });

  it('lists the open ones the person may use, and says nothing of the others', async () => {
    const { externalId, first, second, inSecond } = await twoLms();
    expect((await lmsOfAccount(t.db, externalId)).map(({ id }) => id).sort()).toEqual(
      [first, second].sort(),
    );
    await deactivate(inSecond);
    expect((await lmsOfAccount(t.db, externalId)).map(({ id }) => id)).toEqual([first]);
  });
});

describe('an email added elsewhere by an admin', () => {
  it('never puts an account that is somebody already into a second organisation', async () => {
    const { externalId } = await twoLms();
    const third = await seedOrganisation(t.db);
    const email = `added-${externalId}@example.test`;
    const waiting = await seedPerson(t.db, third, { email });

    expect(await linkFirstSignIn(t.db, { subject: externalId, email })).toEqual({ linked: false });
    const [row] = await t.db.select().from(users).where(eq(users.id, waiting));
    expect(row).toMatchObject({ externalId: null, status: 'invited' });
  });
});

describe('one organisation only', () => {
  it('is that one or none, and never the first', async () => {
    const { externalId, second, inSecond } = await twoLms();
    const stranger = await seedOrganisation(t.db);
    const by = (id: string) => findPersonForSignIn(t.db, externalId, [], { in: id });
    expect(await by(second)).toMatchObject({ id: inSecond, organisationId: second });
    expect(await by(stranger)).toBeUndefined();
    expect(await findPersonBySubject(t.db, externalId, 'only')).toBeUndefined();
    await deactivate(inSecond);
    expect(await by(second)).toMatchObject({ id: inSecond, status: 'deactivated' });
  });
});

describe('hasSharedSignIn', () => {
  it('knows an account by its sign-in, and never by an email somebody typed in', async () => {
    const { inFirst } = await twoLms();
    expect(await hasSharedSignIn(t.db, inFirst)).toBe(true);

    const [a, b, c] = await Promise.all([1, 2, 3].map(() => seedOrganisation(t.db)));
    const email = `${subject()}@example.test`;
    const waiting = await seedPerson(t.db, a, { email });
    await seedPerson(t.db, b, { email });
    expect(await hasSharedSignIn(t.db, waiting)).toBe(false);
    // Somebody signed in with that address there: it is an account in use.
    await seedPerson(t.db, c, { email, externalId: subject() });
    expect(await hasSharedSignIn(t.db, waiting)).toBe(true);
  });
});
