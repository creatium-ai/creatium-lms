import { execFileSync } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';

/** What the tests set up and look at: the database, Keycloak, the mail and the invented Google. */

const API = 'http://localhost:4000';
const KEYCLOAK = 'http://localhost:8080';
const GOOGLE = 'http://127.0.0.1:9443';
const MAIL = 'http://127.0.0.1:8025/api/v1';
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const PASSWORD = process.env.PERSON_PASSWORD ?? '';

// Google

export interface GooglePerson {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  hd?: string;
  answer?: string;
  ask?: boolean;
  hold?: boolean;
  claims?: Record<string, unknown>;
  userinfo?: Record<string, unknown>;
  wrongKey?: boolean;
  lifetime?: number;
  tokenStatus?: number;
  state?: string;
}
export interface Seen {
  path: string;
  query: Record<string, string>;
  secretSent: string | false;
  secretInAddress: boolean;
}

async function control(path: string, body?: unknown): Promise<{ seen: Seen[] }> {
  const init = body === undefined ? {} : { method: 'PUT', body: JSON.stringify(body) };
  const answer = await fetch(GOOGLE + path, init);
  expect(answer.ok).toBe(true);
  return (await answer.json()) as { seen: Seen[] };
}
export const googleSays = (person: GooglePerson) => control('/next', person);
export const googleDown = (down: boolean) => control('/down', { down });
export const googleSaw = async (): Promise<Seen[]> => (await control('/seen')).seen;

// The database

export function sql(text: string): string[][] {
  const printed = execFileSync(
    'docker',
    'compose exec -T postgres psql -U lms -d lms -v ON_ERROR_STOP=1 -qAtF |'.split(' '),
    { cwd: ROOT, encoding: 'utf8', input: text },
  );
  return printed.split('\n').flatMap((line) => (line === '' ? [] : [line.split('|')]));
}
const quoted = (value: string): string => `'${value.replaceAll("'", "''")}'`;

export interface Company {
  id: string;
  slug: string;
  name: string;
}
export function company(name: string, theme: 'paper' | 'studio' = 'paper'): Company {
  const id = randomUUID();
  const slug = `${name.toLowerCase().replaceAll(' ', '-')}-${id.slice(0, 6)}`;
  sql(`insert into organisations (id, name, slug, learner_theme)
       values ('${id}', ${quoted(name)}, '${slug}', '${theme}')`);
  return { id, slug, name };
}

interface Member {
  status?: 'invited' | 'active' | 'deactivated';
  role?: string;
  account?: string;
}
export function member(at: Company, email: string, given: Member = {}): string {
  const { status = 'invited', role, account: subject } = given;
  const id = randomUUID();
  sql(`insert into users (id, organisation_id, email, status, deactivated_at, external_id, linked_at)
       values ('${id}', '${at.id}', ${quoted(email.toLowerCase())}, '${status}',
         ${status === 'deactivated' ? 'now()' : 'null'},
         ${subject ? `'${subject}', now()` : 'null, null'})`);
  if (role) {
    sql(`insert into role_assignments (organisation_id, user_id, role)
         values ('${at.id}', '${id}', '${role}')`);
  }
  return id;
}
/** The link of an invite, whose token only the mail would hold otherwise. */
export function inviteLink(at: Company, userId: string): string {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  sql(`insert into person_invites (organisation_id, user_id, token_hash, expires_at)
       values ('${at.id}', '${userId}', '${hash}', now() + interval '1 day')`);
  return `/${at.slug}/invite/${token}`;
}
/** Everyone with this address: company, state and account. */
export const peopleWith = (email: string) =>
  sql(`select o.slug, u.status, coalesce(u.external_id, '') from users u
       join organisations o on o.id = u.organisation_id
       where u.email = ${quoted(email.toLowerCase())} order by o.slug`).map(
    ([slug, status, subject]) => ({ slug, status, account: subject }),
  );
/** The accounts Google opens with this address of their own, by Google's id. */
export const linksOf = (account: string): string[] =>
  sql(`select google_id from google_accounts where subject = ${quoted(account)}`).flat();
export const giveService = (alias: string, at: Company) =>
  sql(`insert into sign_in_services (alias, organisation_id) values ('${alias}', '${at.id}')
       on conflict (alias) do update set organisation_id = excluded.organisation_id`);

/** Ties a Google account to an account, as an earlier sign-in with Google did. */
export function linkTo(googleId: string, subject: string, email: string): void {
  const hash = createHash('sha256').update(email.toLowerCase()).digest('hex');
  sql(`insert into google_accounts (google_id, subject, email_hash)
       values ('${googleId}', '${subject}', '${hash}')`);
}
/** What the activity logs say about ties to Google, for every person of the account. */
export const linkedIn = (subject: string) =>
  sql(`select e.target_id, e.details, translate(row_to_json(e)::text, '|', '')
       from audit_events e join users u on u.id = e.target_id
       where e.action = 'person.google_linked' and u.external_id = ${quoted(subject)}
       order by e.id`).map(([target = '', details, row]) => ({ target, details, row }));

// The API, as our own web server asks it

/** The status, and the fields of the request that an error names. */
export async function sendCompany(ticket: string, slug: string) {
  const answer = await fetch(`${API}/google-sign-in/company`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket, name: 'Made Works', slug }),
  });
  const fields = [...(await answer.text()).matchAll(/"path":"([^"]*)"/g)].map(([, path]) => path);
  return { status: answer.status, fields: answer.ok ? [] : fields };
}
export const signInPageOf = async ({ slug }: Company): Promise<unknown> =>
  (await fetch(`${API}/companies/${slug}`)).json();

// Keycloak

async function adminToken(): Promise<string> {
  const answer = await fetch(`${KEYCLOAK}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: 'admin-cli',
      grant_type: 'password',
      username: 'admin',
      password: process.env.KEYCLOAK_ADMIN_PASSWORD ?? '',
    }),
  });
  return ((await answer.json()) as { access_token: string }).access_token;
}
export async function keycloak(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<Response> {
  const answer = await fetch(`${KEYCLOAK}/admin/realms/lms${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await adminToken()}`,
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const said = answer.ok ? '' : await answer.clone().text();
  expect(answer.ok, `Keycloak ${method} ${path}: ${answer.status} ${said}`).toBe(true);
  return answer;
}
export interface Account {
  id: string;
  email: string;
  emailVerified: boolean;
  enabled: boolean;
}
export const accountsWith = async (email: string): Promise<Account[]> =>
  (await (
    await keycloak(`/users?${new URLSearchParams({ email, exact: 'true' }).toString()}`)
  ).json()) as Account[];

const SEED = 'invented-seed-for-tests';
const AUTHENTICATOR = {
  type: 'otp',
  userLabel: 'phone',
  secretData: JSON.stringify({ value: SEED }),
  credentialData: JSON.stringify({
    subType: 'totp',
    digits: 6,
    counter: 0,
    period: 30,
    algorithm: 'HmacSHA1',
  }),
};
/** What the authenticator of an account made with `twoStep` shows now. */
export function authenticatorCode(): string {
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac('sha1', SEED).update(step).digest();
  const at = (mac.at(-1) ?? 0) & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

interface NewAccount {
  twoStep?: boolean;
  password?: boolean;
  byCode?: boolean;
  admin?: boolean;
  verified?: boolean;
  enabled?: boolean;
}
export async function account(email: string, given: NewAccount = {}): Promise<string> {
  const { password, twoStep, byCode = false, verified = true, enabled = true } = given;
  await keycloak('/users', {
    username: email,
    email,
    emailVerified: verified,
    enabled,
    firstName: 'Kim',
    lastName: 'Example',
    credentials: [
      ...(password ? [{ type: 'password', value: PASSWORD, temporary: false }] : []),
      ...(twoStep ? [AUTHENTICATOR] : []),
    ],
  });
  const [made] = await accountsWith(email);
  const id = made?.id ?? '';
  for (const name of [
    ...(byCode ? ['lms-signs-in-by-code'] : []),
    ...(given.admin ? ['lms-admin'] : []),
  ]) {
    const role: unknown = await (await keycloak(`/roles/${name}`)).json();
    await keycloak(`/users/${id}/role-mappings/realm`, [role]);
  }
  return id;
}

// Mail

interface Mail {
  ID: string;
  To: { Address: string }[];
}
export async function mailsTo(email: string): Promise<string[]> {
  const answer = await fetch(`${MAIL}/messages?limit=500`);
  const { messages } = (await answer.json()) as { messages: Mail[] };
  const same = (address: string) => address.toLowerCase() === email.toLowerCase();
  return messages.filter(({ To }) => To.some((to) => same(to.Address))).map(({ ID }) => ID);
}
/** The code in the newest mail, once there are more than `before`. */
export async function codeFor(email: string, before = 0): Promise<string> {
  await expect.poll(async () => (await mailsTo(email)).length).toBeGreaterThan(before);
  const [newest] = await mailsTo(email);
  const { Text } = (await (await fetch(`${MAIL}/message/${newest}`)).json()) as { Text: string };
  return /\b\d{6}\b/.exec(Text)?.[0] ?? '';
}

// The browser

export const googleButton = (page: Page): Locator =>
  page.getByRole('button', { name: /google/i }).or(page.getByRole('link', { name: /google/i }));

/** Opens a page, also while the last one is still on its way somewhere. */
export const open = (page: Page, path: string): Promise<void> =>
  expect(async () => {
    await page.goto(path);
  }).toPass({ timeout: 15_000 });

export async function throughGoogle(page: Page, from = '/sign-in'): Promise<void> {
  await open(page, from);
  await googleButton(page).click();
}
/** The same, and waits for what our own server makes of Google's answer. */
export async function thereAndBack(page: Page, from?: string): Promise<void> {
  const answered = page.waitForResponse((one) => one.url().includes('/auth/google/callback'));
  await throughGoogle(page, from);
  await answered;
  await page.waitForLoadState('networkidle');
}
/** What the sign-up page keeps between Google and the company's name. */
export async function ticketOf(page: Page): Promise<string> {
  const cookies = await page.context().cookies('http://localhost:3000/sign-up');
  const kept = cookies.find(({ name }) => name === 'lms_google_company')?.value ?? '';
  expect(kept, 'the last step of the sign-up').not.toBe('');
  return (JSON.parse(Buffer.from(kept, 'base64url').toString()) as { ticket: string }).ticket;
}
export async function isSignedIn(page: Page): Promise<boolean> {
  const cookies = await page.context().cookies('http://localhost:3000');
  return cookies.some(({ name, value }) => name === 'lms_access_token' && value !== '');
}
export const expectSignedIn = (page: Page) =>
  expect.poll(() => isSignedIn(page), { message: 'signed in' }).toBe(true);

/** Whom the browser is signed in as at Keycloak, from the token it holds. */
export async function accountOf(page: Page): Promise<string> {
  const cookies = await page.context().cookies('http://localhost:3000');
  const jwt = ['lms_access_token', 'lms_access_token.1']
    .map((name) => cookies.find((one) => one.name === name)?.value ?? '')
    .join('');
  const claims = Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString();
  return (JSON.parse(claims || '{}') as { sub?: string }).sub ?? '';
}
/** As the menu's own form sends it. */
export async function signOut(page: Page): Promise<void> {
  await open(page, '/learner');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => {
    const form = document.createElement('form');
    form.method = 'post';
    form.action = '/auth/sign-out';
    document.body.append(form);
    form.submit();
  });
  await expect.poll(() => isSignedIn(page)).toBe(false);
}
export async function askForCode(page: Page, email: string, from = '/sign-in'): Promise<void> {
  await open(page, from);
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=email]').press('Enter');
}
export async function byCode(page: Page, email: string, from = '/sign-in'): Promise<void> {
  const before = (await mailsTo(email)).length;
  await askForCode(page, email, from);
  await page.locator('input[name=code]').fill(await codeFor(email, before));
  await page.locator('input[name=code]').press('Enter');
}
export async function byPassword(page: Page, email: string): Promise<void> {
  await open(page, '/sign-in');
  await page.locator('input[name=email]').fill(email);
  await page.getByRole('button', { name: /use your password/i }).click();
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('input[name=password]').press('Enter');
}

let serial = 0;
/** An address in an invented Google Workspace, and a Google account nobody else in the run has. */
export function newcomer(first = 'kim') {
  serial += 1;
  const mark = `${Date.now()}${serial}`;
  return { email: `${first}.${mark}@example.com`, sub: `9${mark}`, hd: 'example.com' };
}
