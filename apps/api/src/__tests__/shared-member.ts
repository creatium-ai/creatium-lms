import { type JWTPayload } from 'jose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { COMPANY_HEADERS, type Role } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { type AppOptions } from '../app.js';
import { loggedApp } from './logged-app.js';
import { giveRoleRow } from './people.js';
import { startSignIn, type SignIn } from './sign-in.js';

export function sharedMembers() {
  let t: OpenTestDb;
  let signIn: SignIn;

  beforeAll(async () => {
    t = await openTestDb();
    signIn = await startSignIn(t.db);
  });
  afterAll(async () => {
    await signIn.idp.close();
    await t.close();
  });
  beforeEach(() => {
    for (const key of ['COMPANY_SIGN_UP', 'COMPANY_ADDRESSES', 'COMPANY_SHARED_ACCOUNTS']) {
      vi.stubEnv(key, 'true');
    }
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
    vi.stubEnv('COMPANY_SIGN_UP_MORE', 'admins');
  });
  afterEach(() => vi.unstubAllEnvs());

  return async (roles: [Role[], Role[]], invites?: AppOptions['invites']) => {
    const { db } = t;
    const { app } = loggedApp({ db, authenticate: signIn.authenticate, invites });
    const sub = crypto.randomUUID();
    const email = `${sub}@example.test`;
    const join = async (held: Role[]) => {
      const org = await seedOrganisation(db);
      const id = await seedPerson(db, org, { externalId: sub, email, status: 'active' });
      for (const role of held) {
        await giveRoleRow(t, org, id, role);
      }
      return { org, id };
    };
    const first = await join(roles[0]);
    const second = await join(roles[1]);

    // Keep the same signed token when switching tabs or after a role changes.
    async function session(claims: JWTPayload = {}) {
      const token = await signIn.idp.token({
        sub,
        email,
        sign_in_service_reported: true,
        ...claims,
      });
      const agent = request(app);
      return (org: string, method: 'get' | 'post' | 'put' | 'delete', path: string) =>
        agent[method](path)
          .set('authorization', `Bearer ${token}`)
          .set({ [COMPANY_HEADERS.open]: org, [COMPANY_HEADERS.page]: org });
    }
    return { db, app, first, second, session };
  };
}
