import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { vi } from 'vitest';
import {
  CompanySignInPass,
  GoogleSignInResponse,
  type GoogleSignInBody,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson } from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { createApp } from '../../app.js';
import { newLinkSecret } from '../../invites/link.js';
import { fakeMailer } from '../../mail/mailer.js';
import { startFakeKeycloak, type FakeUser } from '../../sign-in-accounts/__tests__/fake-server.js';
import { fetchHttp } from '../../sign-in-accounts/http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';
import { FAKE_CLIENT, startFakeGoogle } from './fake-google.js';

export const PATH = '/google-sign-in';
export const nonce = 'n'.repeat(43);
const sent = { code: 'one-time', verifier: 'v'.repeat(43), nonce };
export const password = { type: 'password', value: 'theirs', temporary: false };
export const authenticator = { type: 'otp', value: '', temporary: false };
export const BY_CODE = 'lms-signs-in-by-code';

function switchOn(origin: string): void {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
  vi.stubEnv('GOOGLE_CLIENT_ID', FAKE_CLIENT.id);
  vi.stubEnv('GOOGLE_CLIENT_SECRET', FAKE_CLIENT.secret);
  vi.stubEnv('GOOGLE_TEST_PROVIDER', origin);
}

/** An API with an invented Google and an invented sign-in server beside it. */
export async function openGoogleWorld() {
  const t = await openTestDb();
  const [google, keycloak] = await Promise.all([startFakeGoogle(), startFakeKeycloak()]);
  const logs = captureLogs();
  const mailer = fakeMailer();
  keycloak.offersCode = true;
  switchOn(google.origin);
  const server = () =>
    createApp({
      db: t.db,
      logger: createLogger({ service: 'test', destination: logs.stream }),
      invites: {
        mailer,
        accounts: keycloakAccounts(keycloak.settings, { http: fetchHttp(), log: () => undefined }),
        webOrigin: 'https://learn.example.test',
      },
    });
  let app = server();
  return {
    t,
    google,
    keycloak,
    logs,
    mailer,
    post: (path: string, body: object) => localRequest(app, 'post', path, body),
    get: (path: string) => localRequest(app, 'get', path),
    restart: () => (app = server()),
    close: async () => {
      vi.unstubAllEnvs();
      await Promise.all([google.close(), keycloak.close(), t.close()]);
    },
  };
}
export type GoogleWorld = Awaited<ReturnType<typeof openGoogleWorld>>;

/** Somebody with a Gmail address nobody else in the tests has. */
export const somebody = () => {
  const id = randomUUID();
  return { sub: `google-${id}`, email: `kim-${id}@gmail.com` };
};
export type Somebody = ReturnType<typeof somebody>;

export const kitOf = (w: GoogleWorld) => ({
  /** Presses the button and comes back from Google as this person. */
  press: async (
    claims: Record<string, unknown>,
    body: Partial<GoogleSignInBody> = {},
  ): Promise<GoogleSignInResponse> => {
    w.google.claims = { email_verified: true, nonce, ...claims };
    const answer = await w.post(PATH, { ...sent, ...body });
    if (answer.status !== 200) {
      throw new Error(`${answer.status} ${JSON.stringify(answer.body)}`);
    }
    return GoogleSignInResponse.parse(answer.body);
  },
  pressFor: (claims: Record<string, unknown>, body: Partial<GoogleSignInBody> = {}) => {
    w.google.claims = { email_verified: true, nonce, ...claims };
    return w.post(PATH, { ...sent, ...body });
  },
  account: (email: string, facts: Partial<FakeUser> = {}): FakeUser => {
    const user: FakeUser = {
      id: randomUUID(),
      username: email,
      email,
      emailVerified: true,
      enabled: true,
      requiredActions: [],
      credentials: [password],
      links: [],
      roles: ['default-roles-lms'],
      ...facts,
    };
    w.keycloak.users.push(user);
    return user;
  },
  /** A company with this person in it. */
  company: async (email: string, person: { externalId?: string } = {}) => {
    const id = await seedOrganisation(w.t.db);
    await seedPerson(w.t.db, id, { email, ...person });
    return id;
  },
  signsInItself: (organisationId: string) =>
    w.t.db.insert(schema.signInServices).values({ alias: `sso-${organisationId}`, organisationId }),
  invite: async (email: string) => {
    const { db } = w.t;
    const organisationId = await seedOrganisation(db);
    const userId = await seedPerson(db, organisationId, { email, status: 'invited' });
    const { value, hash } = newLinkSecret();
    const expiresAt = new Date(Date.now() + 86_400_000);
    await db
      .insert(schema.personInvites)
      .values({ organisationId, userId, tokenHash: hash, expiresAt });
    return { invite: value, organisationId };
  },
  links: (sub: string) =>
    w.t.db.select().from(schema.googleAccounts).where(eq(schema.googleAccounts.googleId, sub)),
  /** What the activity log says of tying a Google account to somebody with this address. */
  linkedIn: (email: string) =>
    w.t.db
      .select({
        actorId: schema.auditEvents.actorId,
        organisationId: schema.auditEvents.organisationId,
        details: schema.auditEvents.details,
      })
      .from(schema.auditEvents)
      .innerJoin(schema.users, eq(schema.users.id, schema.auditEvents.targetId))
      .where(
        and(eq(schema.users.email, email), eq(schema.auditEvents.action, 'person.google_linked')),
      ),
  peopleWith: (email: string) =>
    w.t.db.select().from(schema.users).where(eq(schema.users.email, email)),
  /** The id of the account a pass opens. */
  opens: (answer: GoogleSignInResponse): string | undefined => {
    if (answer.kind !== 'sign_in') {
      return undefined;
    }
    const [subject] = CompanySignInPass.parse(answer.signInPass).split('.');
    return Buffer.from(subject, 'base64url').toString();
  },
});
export type Kit = ReturnType<typeof kitOf>;
