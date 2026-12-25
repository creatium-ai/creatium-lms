import { expect, test, type Page } from '@playwright/test';
import {
  account,
  company,
  expectSignedIn,
  giveService,
  googleDown,
  googleSays,
  isSignedIn,
  keycloak,
  linkedIn,
  linkTo,
  member,
  newcomer,
  peopleWith,
  sendCompany,
  signInPageOf,
  signOut,
  thereAndBack,
  throughGoogle,
  ticketOf,
} from './world';

test.beforeEach(async () => {
  await googleDown(false);
  await googleSays({});
});

/** Someone at the last step of a sign-up, with a sign-in account from before or without one. */
async function atLastStep(page: Page, before: 'new' | 'account') {
  const person = newcomer();
  const id = before === 'account' ? await account(person.email, { byCode: true }) : undefined;
  await googleSays({ email: person.email, sub: person.sub, hd: person.hd });
  await thereAndBack(page, '/sign-up');
  return { ...person, id, ticket: await ticketOf(page), slug: `works-${person.sub}` };
}
/** Someone new is active from their first sign-in on, as after a sign-up by code. */
const WAITING = { status: 'invited', account: '' };
const START_AGAIN = { status: 400, fields: ['body.ticket'] };

for (const before of ['new', 'account'] as const) {
  test.describe(`the last step of a sign-up, ${before === 'new' ? 'for someone new' : 'for an account in no company'}`, () => {
    test('a ticket makes one company', async ({ page }) => {
      const { email, ticket, slug, id } = await atLastStep(page, before);
      expect(await sendCompany(ticket, slug)).toEqual({ status: 200, fields: [] });
      expect(await sendCompany(ticket, slug)).toEqual(START_AGAIN);
      expect(await sendCompany(ticket, `${slug}-b`)).toEqual(START_AGAIN);
      expect(peopleWith(email)).toEqual([
        { slug, ...(id ? { status: 'active', account: id } : WAITING) },
      ]);
      expect(linkedIn(email)).toMatchObject([{ details: '{}' }]);
    });

    for (const [what, end] of [
      ['the same address', ''],
      ['two addresses', '-b'],
    ] as const) {
      test(`sent twice at the same moment with ${what}, it makes one`, async ({ page }) => {
        for (let round = 0; round < 2; round += 1) {
          await page.context().clearCookies();
          const { email, ticket, slug } = await atLastStep(page, before);
          const both = await Promise.all([
            sendCompany(ticket, slug),
            sendCompany(ticket, slug + end),
          ]);
          both.sort((a, b) => a.status - b.status);
          expect.soft(both).toEqual([{ status: 200, fields: [] }, START_AGAIN]);
          expect(peopleWith(email)).toHaveLength(1);
        }
      });
    }

    test('when the address is taken, the same ticket works with another', async ({ page }) => {
      const { email, ticket, slug } = await atLastStep(page, before);
      expect(await sendCompany(ticket, company('Taken Works').slug)).toMatchObject({ status: 409 });
      expect(peopleWith(email)).toHaveLength(0);
      expect(await sendCompany(ticket, slug)).toEqual({ status: 200, fields: [] });
      expect(peopleWith(email)).toMatchObject([{ slug }]);
    });
  });
}

test.describe('when something changed before the last step', () => {
  const changes: [string, (id: string, email: string) => unknown][] = [
    ['the account has another address', (id) => change(id, { email: newcomer('later').email })],
    ['the account is disabled', (id) => change(id, { enabled: false })],
    ['the account is gone', (id) => keycloak(`/users/${id}`, undefined, 'DELETE')],
    [
      'the account joined a company',
      (id, email) => member(company('Joined Works'), email, { status: 'active', account: id }),
    ],
  ];
  async function change(id: string, what: object): Promise<void> {
    const now = (await (await keycloak(`/users/${id}`)).json()) as object;
    await keycloak(`/users/${id}`, { ...now, ...what }, 'PUT');
  }
  for (const [what, make] of changes) {
    test(`${what}: they start again`, async ({ page }) => {
      const { email, ticket, slug, id = '' } = await atLastStep(page, 'account');
      await make(id, email);
      const before = peopleWith(email);
      expect(await sendCompany(ticket, slug)).toEqual(START_AGAIN);
      expect(peopleWith(email)).toEqual(before);
    });
  }

  test('an account was made for the address: they start again', async ({ page }) => {
    const { email, ticket, slug } = await atLastStep(page, 'new');
    await account(email, { byCode: true });
    expect(await sendCompany(ticket, slug)).toEqual(START_AGAIN);
    expect(peopleWith(email)).toHaveLength(0);
  });
});

test('an account tied to Google keeps its own address in the new company', async ({ page }) => {
  const { email, sub } = newcomer();
  const id = await account(email, { byCode: true });
  linkTo(sub, id, email);
  // Another address at Google now, and not one Google looks after.
  const { email: later } = newcomer('later');
  await googleSays({ email: later, sub });
  await thereAndBack(page, '/sign-up');
  await expect(page.getByText(email)).toBeVisible();
  const slug = `works-${sub}`;
  expect(await sendCompany(await ticketOf(page), slug)).toEqual({ status: 200, fields: [] });
  expect(peopleWith(email)).toMatchObject([{ slug, account: id }]);
  expect(peopleWith(later)).toHaveLength(0);
});

test('the page asks to continue with Google again, and that works', async ({ page }) => {
  const { email, ticket, slug } = await atLastStep(page, 'new');
  expect(await sendCompany(ticket, slug)).toMatchObject({ status: 200 });
  await page.getByLabel('Company name').fill(`Again ${slug}`);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('Continue with Google again to finish.')).toBeVisible();
  expect(await isSignedIn(page)).toBe(false);
  await page.screenshot({ path: 'google-sign-in/out/pictures/again.png' });
  await throughGoogle(page, '/sign-up');
  await expectSignedIn(page);
  expect(peopleWith(email)).toHaveLength(1);
});

test('the activity log has the tie once in each company of the account', async ({ page }) => {
  const { email, sub, hd } = newcomer();
  const id = await account(email, { byCode: true });
  const places = [company('First Works'), company('Second Works')];
  const people = places.map((at) => member(at, email, { status: 'active', account: id }));
  const gone = member(company('Past Works'), email, { status: 'deactivated', account: id });
  await googleSays({ email, sub, hd });
  await throughGoogle(page);
  await expectSignedIn(page);
  const first = linkedIn(email);
  expect(first.map(({ target }) => target).sort()).toEqual([...people].sort());
  expect(first.map(({ target }) => target)).not.toContain(gone);
  for (const { details, row } of first) {
    expect(details).toBe('{}');
    expect(row).not.toContain(email);
    expect(row).not.toContain(sub);
  }
  await signOut(page);
  await throughGoogle(page);
  await expectSignedIn(page);
  expect(linkedIn(email)).toEqual(first);
});

test('a company says that it has a sign-in of its own, and others do not', async () => {
  const own = company('Own Works');
  giveService('north-sso', own);
  expect(await signInPageOf(own)).toMatchObject({ name: own.name, ownSignIn: true });
  expect(await signInPageOf(company('Open Works'))).not.toHaveProperty('ownSignIn');
});
