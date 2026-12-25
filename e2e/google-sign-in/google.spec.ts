import { expect, test, type Page } from '@playwright/test';
import {
  account,
  accountOf,
  accountsWith,
  authenticatorCode,
  byCode,
  byPassword,
  company,
  expectSignedIn,
  giveService,
  googleButton,
  googleDown,
  googleSaw,
  googleSays,
  inviteLink,
  isSignedIn,
  keycloak,
  linksOf,
  mailsTo,
  member,
  newcomer,
  peopleWith,
  signOut,
  thereAndBack,
  throughGoogle,
} from './world';

const LEARNER = /\/learner/;

test.beforeEach(async () => {
  await googleDown(false);
  await googleSays({});
});

/** Someone with an account and a place in one company, as after an earlier sign-in. */
async function known(given: Parameters<typeof account>[1] = { byCode: true }) {
  const person = newcomer();
  const at = company('North Works');
  const id = await account(person.email, given);
  member(at, person.email, { status: 'active', account: id });
  return { ...person, at, id };
}
const enters = async (page: Page, id: string): Promise<void> => {
  await expectSignedIn(page);
  expect(await accountOf(page)).toBe(id);
};
/** Google's answer did not sign anybody in, and the page says so instead of breaking. */
async function staysOut(page: Page): Promise<void> {
  await expect(page).toHaveURL(/localhost:(3000|8080)/);
  await expect(page.getByRole('heading').first()).toBeVisible();
  expect(await isSignedIn(page)).toBe(false);
}

test.describe('someone the LMS knows', () => {
  for (const [how, given] of [
    ['an emailed code', { byCode: true }],
    ['a password', { password: true }],
  ] as const) {
    test(`who signs in with ${how} gets the same account, and no mail`, async ({ page }) => {
      const { email, sub, hd, id } = await known(given);
      await googleSays({ email, sub, hd });
      await throughGoogle(page);
      await enters(page, id);
      await expect(page).toHaveURL(LEARNER);
      expect(await accountsWith(email)).toHaveLength(1);
      expect(await mailsTo(email)).toHaveLength(0);
    });
  }

  test('can still use the emailed code afterwards, and Google again', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    await signOut(page);
    await byCode(page, email);
    await enters(page, id);
    await signOut(page);
    await throughGoogle(page);
    await enters(page, id);
  });

  test('can still use the password afterwards', async ({ page }) => {
    const { email, sub, hd, id } = await known({ password: true });
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    await signOut(page);
    await byPassword(page, email);
    await enters(page, id);
  });

  test('is found when Google writes the address in capitals', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email: email.toUpperCase(), sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    expect(await accountsWith(email)).toHaveLength(1);
  });

  test('keeps the account when the address changes at Google', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    await signOut(page);
    const { email: later } = newcomer('later');
    await googleSays({ email: later, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    expect(await accountsWith(later)).toHaveLength(0);
  });

  test('is not opened by another Google account with the same address', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    await signOut(page);
    await googleSays({ email, sub: newcomer().sub, hd });
    await thereAndBack(page);
    expect(await isSignedIn(page)).toBe(false);
  });

  test('gets no second account for an address with a tag', async ({ page }) => {
    const { email, sub, hd } = await known();
    const tagged = email.replace('@', '+tag@');
    await googleSays({ email: tagged, sub, hd });
    await thereAndBack(page);
    // Another mailbox as far as anyone here can tell, so never the account without the tag.
    expect(peopleWith(tagged)).toHaveLength(0);
    if (await isSignedIn(page)) {
      expect((await accountsWith(email))[0]?.id).not.toBe(await accountOf(page));
    }
  });
});

test.describe('whose mailbox it is', () => {
  for (const [what, claims] of [
    ['Google has not verified the address', { email_verified: false }],
    ['Google says it is verified, as text', { claims: { email_verified: 'false' } }],
    ['Google says nothing about it', { claims: { email_verified: null } }],
    ['the mailbox is not kept by Google', { hd: undefined }],
    ['the Workspace is empty', { hd: '' }],
  ] as const) {
    test(`Google alone does not sign in when ${what}`, async ({ page }) => {
      const { email, sub, hd } = await known();
      await googleSays({ email, sub, hd, ...claims });
      await thereAndBack(page);
      expect(await isSignedIn(page)).toBe(false);
    });
  }

  test('a Workspace with several domains may name another one', async ({ page }) => {
    const { email, sub, id } = await known();
    await googleSays({ email, sub, hd: 'main.example.org' });
    await throughGoogle(page);
    await enters(page, id);
  });

  test('an address at Google itself needs no Workspace', async ({ page }) => {
    // Shorter than Google allows, so that it can belong to nobody.
    const email = `k${Date.now() % 1000}@gmail.com`;
    const { sub } = newcomer();
    const id = await account(email, { byCode: true });
    member(company('South Works'), email, { status: 'active', account: id });
    await googleSays({ email, sub });
    await throughGoogle(page);
    await enters(page, id);
  });

  test('an account whose address was never proven is not handed over as it is', async ({
    page,
  }) => {
    const { email, sub, hd } = newcomer();
    // Someone else made it, with a password of theirs.
    const id = await account(email, { password: true, verified: false });
    await googleSays({ email, sub, hd });
    await thereAndBack(page);
    if ((await isSignedIn(page)) && (await accountOf(page)) === id) {
      await signOut(page);
      await byPassword(page, email);
      await page.waitForLoadState('networkidle');
      expect(await isSignedIn(page), 'the first password still opens the account').toBe(false);
    }
  });
});

test.describe('which company', () => {
  test('an invited person joins with the button on the invite', async ({ page }) => {
    const { email, sub, hd } = newcomer();
    const at = company('Invite Works');
    const link = inviteLink(at, member(at, email));
    await googleSays({ email, sub, hd });
    await throughGoogle(page, link);
    await expectSignedIn(page);
    await expect(page).toHaveURL(LEARNER);
    expect(peopleWith(email)).toMatchObject([{ slug: at.slug, status: 'active' }]);
  });

  test('someone else cannot take the invite', async ({ page }) => {
    const invited = newcomer('ada');
    const { email, sub, hd } = newcomer('eve');
    const at = company('Invite Works');
    const link = inviteLink(at, member(at, invited.email));
    await googleSays({ email, sub, hd });
    await thereAndBack(page, link);
    expect(peopleWith(invited.email)).toMatchObject([{ status: 'invited', account: '' }]);
    expect(peopleWith(email)).toHaveLength(0);
  });

  test('nobody is added to the company whose address they came from', async ({ page }) => {
    const { email, sub, hd } = newcomer();
    const at = company('Closed Works');
    await googleSays({ email, sub, hd });
    await thereAndBack(page, `/${at.slug}`);
    expect(peopleWith(email)).toHaveLength(0);
  });

  test('someone in two companies chooses', async ({ page }) => {
    const { email, sub, hd, id, at } = await known();
    const other = company('Other Works');
    member(other, email, { status: 'active', account: id });
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await expect(page).toHaveURL(/\/account\/lms\/choose/);
    await expect(page.getByText(at.name)).toBeVisible();
    await page.getByText(other.name).click();
    await expect(page).toHaveURL(LEARNER);
  });

  test('someone new goes on to make a company, and is its admin', async ({ page }) => {
    const { email, sub, hd } = newcomer();
    await googleSays({ email, sub, hd });
    await thereAndBack(page, '/sign-up');
    await expect(page.getByText(email)).toBeVisible();
    expect(peopleWith(email)).toHaveLength(0);
    await page.getByLabel('Company name').fill(`New Works ${sub}`);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expectSignedIn(page);
    await expect(page).toHaveURL(/\/admin/);
    const people = peopleWith(email);
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ status: 'active', account: await accountOf(page) });
    expect(await mailsTo(email)).toHaveLength(0);
    await signOut(page);
    await throughGoogle(page);
    await expectSignedIn(page);
    expect(peopleWith(email)).toHaveLength(1);
  });

  test('a sign-up by email beside the button stays on its code after a reload', async ({
    page,
  }) => {
    const { email } = newcomer();
    await page.goto('/sign-up');
    await expect(googleButton(page)).toBeVisible();
    await page.getByLabel('Company name').fill('Reload Works');
    await page.getByLabel('Work email').fill(email);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  });

  test('a deactivated person stays out', async ({ page }) => {
    const { email, sub, hd } = newcomer();
    const id = await account(email, { byCode: true });
    member(company('Past Works'), email, { status: 'deactivated', account: id });
    await googleSays({ email, sub, hd });
    await thereAndBack(page);
    await page.goto('/learner');
    await expect(page.getByText(/deactivated/i).first()).toBeVisible();
    expect(await accountsWith(email)).toHaveLength(1);
  });

  test('a disabled sign-in account stays out, and gets no second one', async ({ page }) => {
    const { email, sub, hd } = await known({ byCode: true, enabled: false });
    await googleSays({ email, sub, hd });
    await thereAndBack(page);
    expect(await isSignedIn(page)).toBe(false);
    expect(await accountsWith(email)).toHaveLength(1);
  });
});

test.describe('a wrong answer signs nobody in', () => {
  for (const [what, answer] of [
    ['it was canceled', { answer: 'cancel' }],
    ['Google reports a problem', { answer: 'temporarily_unavailable' }],
    ['the state is not the one that was sent', { state: 'foreign' }],
    ['the nonce is not the one that was sent', { claims: { nonce: 'foreign' } }],
    ['there is no nonce', { claims: { nonce: null } }],
    ['the token is for another client', { claims: { aud: 'other.apps.example.com' } }],
    ['the token is from somebody else', { claims: { iss: 'https://accounts.example.com' } }],
    ['the token has expired', { lifetime: -600 }],
    ['the token is signed with another key', { wrongKey: true }],
    ['the token has no subject', { claims: { sub: null } }],
    ['the token has no email', { claims: { email: null } }],
    ['Google does not swap the code', { tokenStatus: 503 }],
  ] as const) {
    test(what, async ({ page }) => {
      const { email, sub, hd } = await known();
      await googleSays({ email, sub, hd, ...answer });
      await thereAndBack(page);
      await staysOut(page);
    });
  }

  test('Google is down', async ({ page }) => {
    const { email } = await known();
    await page.goto('/sign-in');
    await googleSays({ email, ask: true });
    await googleButton(page).click();
    await expect(page.getByRole('heading', { name: 'Choose an account' })).toBeVisible();
    // The browser got there, and then the server cannot.
    const go = page.locator('button[value=ok]');
    await page.route('**/choose*', async (route) => {
      const answer = await route.fetch({ maxRedirects: 0 });
      await googleDown(true);
      await route.fulfill({ response: answer });
    });
    const answered = page.waitForResponse((one) => one.url().includes('/auth/google/callback'));
    await go.click();
    await answered;
    await staysOut(page);
    await expect(page.getByRole('heading', { name: /not available/i })).toBeVisible();
    await googleDown(false);
  });
});

test.describe('the browser', () => {
  /** Stops before our own server sees Google's answer, and gives its address. */
  async function answerHeld(page: Page): Promise<string> {
    let address = '';
    await page.route('**/auth/google/callback*', async (route) => {
      address = route.request().url();
      await route.abort();
    });
    await throughGoogle(page).catch(() => undefined);
    await expect.poll(() => address).not.toBe('');
    await page.unroute('**/auth/google/callback*');
    return address;
  }

  test('an answer works only in the browser that asked', async ({ page, browser }) => {
    const { email, sub, hd } = await known();
    await googleSays({ email, sub, hd });
    const address = await answerHeld(page);
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto(address);
    await stranger.waitForLoadState('networkidle');
    expect(await isSignedIn(stranger)).toBe(false);
    await stranger.context().close();
  });

  test('an answer works once', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd });
    const address = await answerHeld(page);
    await page.goto(address);
    await enters(page, id);
    await signOut(page);
    await page.goto(address);
    await page.waitForLoadState('networkidle');
    expect(await isSignedIn(page)).toBe(false);
  });

  test('two tabs can both finish', async ({ page, context }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd, ask: true });
    const second = await context.newPage();
    await throughGoogle(page);
    await throughGoogle(second);
    await page.locator('button[value=ok]').click();
    await enters(page, id);
    await second.locator('button[value=ok]').click();
    await second.waitForURL(/localhost:3000/);
    await expect(second.getByRole('heading').first()).toBeVisible();
    await expect(second).not.toHaveURL(/problem/);
  });

  test('canceling keeps the page they were on', async ({ page }) => {
    await googleSays({ answer: 'cancel' });
    await thereAndBack(page, '/sign-in?tab=2');
    await expect(page).toHaveURL('/sign-in?tab=2');
  });

  test('the same answer again, once signed in, leads home', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd });
    const address = await answerHeld(page);
    await page.goto(address);
    await enters(page, id);
    await expect(page).toHaveURL(LEARNER);
    await page.goto(address);
    await expect(page).toHaveURL(LEARNER);
  });

  test('back and reload do no harm', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd, ask: true });
    await throughGoogle(page);
    await page.goBack();
    await googleButton(page).click();
    await page.locator('button[value=ok]').click();
    await enters(page, id);
    await expect(page).toHaveURL(LEARNER);
    await page.reload();
    await expect(page).toHaveURL(LEARNER);
    await page.goBack();
    await page.goto('/learner');
    await enters(page, id);
  });

  test('it can be tried again after canceling', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ answer: 'cancel' });
    await thereAndBack(page);
    await staysOut(page);
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
  });

  for (const returnTo of [
    'https://evil.example.com/',
    '//evil.example.com',
    '/\\evil.example.com',
  ]) {
    test(`never goes on to ${returnTo}`, async ({ page }) => {
      const { email, sub, hd } = await known();
      await googleSays({ email, sub, hd });
      await page.goto('/sign-in');
      // Sent as it is, past the script that fills in the page they are on.
      const send = () =>
        page.locator('form[action="/auth/google"]').evaluate((form, value) => {
          form.querySelectorAll('input').forEach((field) => (field.value = value));
          (form as HTMLFormElement).submit();
        }, returnTo);
      await googleSays({ answer: 'cancel' });
      const answered = page.waitForResponse((one) => one.url().includes('/auth/google/callback'));
      await expect(googleButton(page)).toBeVisible();
      await send();
      await answered;
      await page.waitForLoadState('networkidle');
      expect(new URL(page.url()).host).toBe('localhost:3000');
      await googleSays({ email, sub, hd });
      await page.goto('/sign-in');
      await expect(googleButton(page)).toBeVisible();
      await send();
      await expectSignedIn(page);
      expect(new URL(page.url()).host).toBe('localhost:3000');
    });
  }

  test('signing out ends it, and Google does not sign back in by itself', async ({ page }) => {
    const { email, sub, hd } = await known();
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await expectSignedIn(page);
    await signOut(page);
    await page.goto('/learner');
    expect(await isSignedIn(page)).toBe(false);
    await expect(googleButton(page)).toBeVisible();
  });
});

test.describe('one use only', () => {
  test('two Google accounts racing for one account: one gets it', async ({ page, browser }) => {
    const { email, hd, id } = await known();
    const other = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
    const [one, two] = [newcomer().sub, newcomer().sub];
    for (const [tab, sub] of [
      [page, one],
      [other, two],
    ] as const) {
      await googleSays({ email, sub, hd, ask: true });
      await throughGoogle(tab);
      await expect(tab.locator('button[value=ok]')).toBeVisible();
    }
    await Promise.all(
      [page, other].map(async (tab) => {
        const answered = tab.waitForResponse((r) => r.url().includes('/auth/google/callback'));
        await tab.locator('button[value=ok]').click();
        await answered;
        await tab.waitForLoadState('networkidle');
      }),
    );
    await expect
      .poll(async () => [await isSignedIn(page), await isSignedIn(other)].filter(Boolean).length)
      .toBe(1);
    const winner = (await isSignedIn(page)) ? one : two;
    expect(linksOf(id)).toEqual([winner]);
    await other.context().close();
  });

  test('the pass for Keycloak opens nothing a second time', async ({ page, browser }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd });
    let sent: { url: string; body: string } | undefined;
    page.on('request', (one) => {
      const body = one.postData() ?? '';
      if (body.includes('lms_sign_in_pass')) {
        sent = { url: one.url(), body };
      }
    });
    await throughGoogle(page);
    await enters(page, id);
    expect(sent, 'a pass was sent').toBeDefined();
    const stranger = await (await browser.newContext()).newPage();
    let code = false;
    stranger.on('request', (one) => {
      code ||= /\/auth\/callback\?.*code=/.test(one.url());
    });
    await stranger.goto('/sign-in');
    await stranger.evaluate(
      ({ url, body }) => {
        const form = document.createElement('form');
        form.method = 'post';
        form.action = url;
        new URLSearchParams(body).forEach((value, name) => {
          const field = document.createElement('input');
          field.name = name;
          field.value = value;
          form.append(field);
        });
        document.body.append(form);
        form.submit();
      },
      sent ?? { url: '', body: '' },
    );
    await stranger.waitForURL(/localhost:8080/);
    await stranger.waitForLoadState('networkidle');
    expect(code, 'Keycloak let the second one in').toBe(false);
    await stranger.context().close();
  });
});

test.describe('what an admin decided', () => {
  test('two-step sign-in still asks for the authenticator', async ({ page }) => {
    const { email, sub, hd, id } = await known({ password: true, twoStep: true });
    await googleSays({ email, sub, hd });
    await thereAndBack(page);
    await expect(page.locator('input[name=otp]')).toBeVisible();
    expect(await isSignedIn(page)).toBe(false);
    await page.locator('input[name=otp]').fill(authenticatorCode());
    await page.locator('input[name=otp]').press('Enter');
    await enters(page, id);
  });

  test('an account that got another address is closed to the old one', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    await signOut(page);
    const { email: later } = newcomer('later');
    await keycloak(`/users/${id}`, { username: later, email: later, emailVerified: true }, 'PUT');
    await thereAndBack(page);
    expect(await isSignedIn(page)).toBe(false);
    expect(linksOf(id)).toEqual([]);
  });
});

test.describe('a company with a sign-in of its own', () => {
  test('shows no button, and the others do', async ({ page }) => {
    const own = company('Own Works');
    giveService('north-sso', own);
    await page.goto(`/${own.slug}`);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('input[name=email]')).toBeVisible();
    await expect(googleButton(page)).toHaveCount(0);
    const { email } = newcomer();
    await page.goto(inviteLink(own, member(own, email)));
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(googleButton(page)).toHaveCount(0);
    await page.goto(`/${company('Open Works').slug}`);
    await expect(googleButton(page)).toBeVisible();
  });

  test('has no say over someone it only invited', async ({ page }) => {
    const { email, sub, hd, id } = await known();
    const own = company('Own Works');
    giveService('north-sso', own);
    member(own, email);
    await googleSays({ email, sub, hd });
    await throughGoogle(page);
    await enters(page, id);
    expect(peopleWith(email)).toContainEqual({ slug: own.slug, status: 'invited', account: '' });
  });

  test('keeps its accounts to itself after Google too', async ({ page }) => {
    const { email, sub, hd, id } = await known({ password: true });
    const own = company('Own Works');
    giveService('north-sso', own);
    member(own, email, { status: 'active', account: id });
    await keycloak(`/users/${id}/federated-identity/north-sso`, {
      identityProvider: 'north-sso',
      userId: `n-${sub}`,
      userName: email,
    });
    await googleSays({ email, sub, hd });
    await thereAndBack(page);
    // Refused, or that company alone. Never the list with both.
    await expect(page).not.toHaveURL(/choose/);
    if (await isSignedIn(page)) {
      await page.goto('/account/lms');
      await expect(page.getByText('North Works')).toHaveCount(0);
    }
  });
});

test.describe('how it looks', () => {
  for (const [name, size] of [
    ['phone', { width: 360, height: 740 }],
    ['desktop', { width: 1366, height: 768 }],
  ] as const) {
    for (const theme of ['paper', 'studio'] as const) {
      test(`${theme} on a ${name}`, async ({ page }) => {
        await page.setViewportSize(size);
        const at = company('Look Works', theme);
        for (const [where, path] of [
          ['root', '/sign-in'],
          ['company', `/${at.slug}`],
          ['sign-up', '/sign-up'],
        ] as const) {
          await page.goto(path);
          await expect(googleButton(page)).toBeVisible();
          await page.waitForLoadState('networkidle');
          const wide = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          expect(wide, `${where} scrolls sideways`).toBeLessThanOrEqual(0);
          const box = await googleButton(page).boundingBox();
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
          await page.screenshot({
            path: `out/pictures/${theme}-${name}-${where}.png`,
            fullPage: true,
          });
        }
      });
    }
  }
});

test('the secret goes to Google alone, and never in an address', async ({ page }) => {
  const secret = process.env.GOOGLE_CLIENT_SECRET ?? '';
  expect(secret.length).toBeGreaterThan(10);
  const bodies: Promise<string>[] = [];
  page.on('response', (answer) => {
    if (answer.url().includes('localhost')) {
      bodies.push(answer.text().catch(() => ''));
    }
  });
  const { email, sub, hd } = await known();
  await googleSays({ email, sub, hd });
  await throughGoogle(page);
  await expectSignedIn(page);
  expect((await Promise.all(bodies)).some((body) => body.includes(secret))).toBe(false);
  const saw = await googleSaw();
  expect(saw.some(({ secretInAddress }) => secretInAddress)).toBe(false);
  expect(saw.filter(({ secretSent }) => secretSent).every(({ path }) => path === '/token')).toBe(
    true,
  );
  const asked = saw.filter(({ path }) => path === '/o/oauth2/v2/auth').at(-1)?.query ?? {};
  expect(asked.state?.length ?? 0).toBeGreaterThan(20);
  expect(asked.nonce?.length ?? 0).toBeGreaterThan(20);
  expect(asked.code_challenge_method).toBe('S256');
  expect(asked.redirect_uri).toBe('http://localhost:3000/auth/google/callback');
});
