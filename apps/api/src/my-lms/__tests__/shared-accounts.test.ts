import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { type InvitedPerson, type SignInAccounts } from '../../invites/accounts.js';
import { accountsOfOneCompany } from '../shared-accounts.js';

let t: OpenTestDb;
let own: InvitedPerson;
let shared: InvitedPerson;

const invited = async (org: string, email: string): Promise<InvitedPerson> => ({
  personId: await seedPerson(t.db, org, { email }),
  organisationId: org,
  email,
  secondStep: true,
});

beforeAll(async () => {
  t = await openTestDb();
  const [here, there] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  own = await invited(here, 'own@example.test');
  shared = await invited(here, 'shared@example.test');
  await invited(there, 'shared@example.test');
});
afterAll(() => t.close());

const ensureFor = vi.fn<SignInAccounts['ensureFor']>();
const choose = vi.fn(() => Promise.resolve({ ok: true as const }));
const open = vi.fn(() => Promise.resolve({ ok: true as const }));
const turnOn = vi.fn(() => Promise.resolve('on' as never));
const accounts = () =>
  accountsOfOneCompany(() => t.db, {
    ensureFor,
    firstPassword: { stateOf: () => Promise.resolve('none'), choose },
    byCode: { offered: () => Promise.resolve(true), open },
    codeLater: { serverRole: 'code', turnOn },
  });

beforeEach(() => {
  for (const spy of [ensureFor, choose, open, turnOn]) {
    spy.mockClear();
  }
});

describe('an account that is, or will be, used in another company too', () => {
  it('is never made to ask for a code by an admin of this one', async () => {
    const { firstPassword, byCode } = accounts();
    await accounts().ensureFor(shared);
    await firstPassword?.choose(shared, 'a passphrase');
    await byCode?.open(shared);

    const plain = { ...shared, secondStep: false };
    expect(ensureFor).toHaveBeenCalledWith(plain);
    expect(choose).toHaveBeenCalledWith(plain, 'a passphrase');
    expect(open).toHaveBeenCalledWith(plain);
  });

  it('is left alone when it gets an admin role later, without saying why', async () => {
    const { personId, email } = shared;
    await expect(
      accounts().codeLater?.turnOn({ personId, email, signInId: null }),
    ).rejects.toThrow();
    expect(turnOn).not.toHaveBeenCalled();
  });
});

it('changes nothing for an account of this company alone', async () => {
  await accounts().ensureFor(own);
  expect(ensureFor).toHaveBeenCalledWith(own);
  const { personId, email } = own;
  await accounts().codeLater?.turnOn({ personId, email, signInId: null });
  expect(turnOn).toHaveBeenCalledOnce();
});
