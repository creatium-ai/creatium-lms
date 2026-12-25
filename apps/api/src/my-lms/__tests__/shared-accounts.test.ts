import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import {
  type InvitedPerson,
  type JoinByInvite,
  type SignInAccounts,
} from '../../invites/accounts.js';
import { accountsOfOneCompany } from '../shared-accounts.js';

let t: OpenTestDb;
let own: InvitedPerson;
let shared: InvitedPerson;
let known: InvitedPerson;

const invited = async (
  org: string,
  email: string,
  externalId: string | null = null,
): Promise<InvitedPerson> => ({
  personId: await seedPerson(t.db, org, { email, externalId }),
  organisationId: org,
  email,
  secondStep: true,
});

beforeAll(async () => {
  t = await openTestDb();
  const [here, there] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  own = await invited(here, 'own@example.test');
  shared = await invited(here, 'shared@example.test');
  await invited(there, 'shared@example.test', 'somebody-there');
  known = await invited(here, 'known@example.test', 'known');
  await invited(there, 'known@example.test', 'known');
  // Typed in elsewhere, and never signed in there.
  await invited(there, 'own@example.test');
});
afterAll(() => t.close());

const ensureFor = vi.fn<SignInAccounts['ensureFor']>();
const choose = vi.fn(() => Promise.resolve({ ok: true as const }));
const join = vi.fn<JoinByInvite>(() => Promise.resolve({ ok: true as const }));
const open = vi.fn(() => Promise.resolve({ ok: true as const }));
const turnOn = vi.fn(() => Promise.resolve('asked' as const));
const accounts = () =>
  accountsOfOneCompany(() => t.db, {
    ensureFor,
    firstPassword: { stateOf: () => Promise.resolve('none'), choose },
    join,
    byCode: { offered: () => Promise.resolve(true), open },
    codeLater: { serverRole: 'code', turnOn },
  });

beforeEach(() => {
  for (const spy of [ensureFor, choose, join, open, turnOn]) {
    spy.mockClear();
  }
});

describe('an account that is, or will be, used in another company too', () => {
  it('is never made to ask for a code by an admin of this one', async () => {
    const { firstPassword, byCode } = accounts();
    await accounts().ensureFor(shared);
    await firstPassword?.choose(shared, 'a passphrase');
    await accounts().join?.(shared, 'a passphrase');
    await accounts().join?.(shared);
    await byCode?.open(shared);

    const plain = { ...shared, secondStep: false };
    expect(ensureFor).toHaveBeenCalledWith({ ...plain, codeBeforeJoin: true });
    expect(choose).toHaveBeenCalledWith(plain, 'a passphrase');
    expect(join.mock.calls).toEqual([
      [plain, 'a passphrase'],
      [plain, undefined],
    ]);
    expect(open).toHaveBeenCalledWith(plain);
  });

  it('is left as it is when it gets an admin role later, with the answer anybody gets', async () => {
    for (const { personId, email } of [shared, known]) {
      const person = { personId, email, signInId: null };
      expect(await accounts().codeLater?.turnOn(person)).toBe('asked');
      expect(turnOn).toHaveBeenLastCalledWith({ ...person, leaveAsIs: true });
    }
  });
});

it('changes nothing for an account of this company alone, whoever typed its email in elsewhere', async () => {
  await accounts().ensureFor(own);
  expect(ensureFor).toHaveBeenCalledWith({ ...own, codeBeforeJoin: true });
  await accounts().join?.(own, 'a passphrase');
  expect(join).toHaveBeenCalledWith(own, 'a passphrase');
  const { personId, email } = own;
  await accounts().codeLater?.turnOn({ personId, email, signInId: null });
  expect(turnOn).toHaveBeenCalledWith({ personId, email, signInId: null, leaveAsIs: false });
});

it('lets no emailed code in before the invite where a company has its own sign-in service', async () => {
  const org = await seedOrganisation(t.db);
  const theirs = await invited(org, 'staff@example.test');
  await t.db.insert(schema.signInServices).values({ alias: 'their-company', organisationId: org });
  await accounts().ensureFor(theirs);
  expect(ensureFor).toHaveBeenCalledWith({ ...theirs, codeBeforeJoin: false });
});
