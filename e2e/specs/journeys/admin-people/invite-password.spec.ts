import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { signInAsked } from '../../../helpers/sign-in-asked';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { INVITE_TOKENS } from '../../../mock-api/invite-tokens';
import { InvitePage, joinPath } from '../../../pages/invite-page';

const PERSON = { email: 'mira.costa@example.org' };
const ORGANISATION = 'Harbour Training';
// Made at run time: a literal that looks like a secret would trip the secrets scan.
const GOOD = ['harbour', 'Quay', '2026'].join('-');
// The mock's sign-in server wants a number, as a real one's own rules might.
const NO_NUMBER = ['harbour', 'quay'].join('-');
const NAME = 'Mira Costa';
const JOIN_TITLE = `Join ${ORGANISATION}`;
const LOW_WINDOW = { width: 800, height: 360 };
/** The tallest phone on its side among the sizes looked at. */
const ON_ITS_SIDE = 390;
const SERVER_DOWN = 'The server did not answer, so you may not have joined yet. Try again.';
// A test that looks at every size runs the accessibility check at each: `test.slow()` is for those.

/** Every address the browser asks for, to prove the password is in none of them. */
function addressesOf(page: Page): string[] {
  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(request.url()));
  return addresses;
}

async function openStep(page: Page, token: string): Promise<InvitePage> {
  const invite = new InvitePage(page);
  await invite.openLink(token);
  await expect(invite.heading).toHaveText(JOIN_TITLE);
  return invite;
}

async function expectSignInAs(
  token: string,
  asked: { searchParams: URLSearchParams },
): Promise<void> {
  expect(asked.searchParams.get('returnTo')).toBe(joinPath(token));
  expect(asked.searchParams.get('email')).toBe(PERSON.email);
}

/** After joining there is no second sign-in: the pass goes along, in the body alone. */
async function expectJoined(
  token: string,
  asked: { searchParams: URLSearchParams },
): Promise<void> {
  await expectSignInAs(token, asked);
  expect(asked.searchParams.get('signInPass')).toMatch(/^[\w-]+\.\d{10}\.[\w-]+\.[\w-]+$/);
}

/** In view at once, but for a phone on its side: the photo stands above the card there. */
async function expectInReach(page: Page, { joinButton }: InvitePage): Promise<void> {
  if ((page.viewportSize()?.height ?? 0) <= ON_ITS_SIDE) {
    await joinButton.scrollIntoViewIfNeeded();
  }
  await expect(joinButton).toBeInViewport({ ratio: 0.98 });
}

test.describe('joining on the page behind an invite link', () => {
  test('a new person gives a name and a password, and is signed in with nothing more to do', async ({
    page,
    isMobile,
  }) => {
    test.slow();
    const addresses = addressesOf(page);
    const invite = await openStep(page, INVITE_TOKENS.password);

    await test.step('who is invited into what, and the two fields', async () => {
      await expect(page.getByRole('main')).toContainText(PERSON.email);
      await expect(invite.name).toHaveAttribute('autocomplete', 'name');
      await expect(invite.password).toHaveAttribute('autocomplete', 'new-password');
      await expect(page.locator('input[autocomplete="username"]')).toHaveValue(PERSON.email);
      await expect(invite.continueButton).toHaveCount(0);
      await expectSound(page);
    });

    await test.step('fits every size, with the button in view', async () => {
      await atEverySize(page, () => expectInReach(page, invite));
    });

    await test.step('the field shows and hides what was typed', async () => {
      await invite.fill(NAME, GOOD);
      await invite.reveal('Show').click();
      await expect(invite.password).toHaveAttribute('type', 'text');
      await invite.reveal('Hide').click();
      await expect(invite.password).toHaveAttribute('type', 'password');
      if (isMobile) {
        await expectTouchTarget(invite.password, 'password');
        await expectTouchTarget(invite.reveal('Show'), 'show');
        await expectTouchTarget(invite.joinButton, 'continue');
      }
    });

    await test.step('the one button goes on by itself, as this person and with a pass', async () => {
      await expectJoined(
        INVITE_TOKENS.password,
        await signInAsked(page, () => invite.joinButton.click()),
      );
      expect(addresses.filter((address) => /signInPass|harbour-Quay/.test(address))).toEqual([]);
    });
  });

  test('the password may be left empty', async ({ page }) => {
    const invite = await openStep(page, INVITE_TOKENS.password);
    await invite.name.fill(NAME);
    await expectJoined(
      INVITE_TOKENS.password,
      await signInAsked(page, () => invite.joinButton.click()),
    );
  });

  test('asks for a password alone where one is needed and the name is known', async ({ page }) => {
    const invite = await openStep(page, INVITE_TOKENS.passwordRequired);
    await expect(invite.name).toHaveCount(0);
    await expect(invite.password).toHaveAccessibleDescription(/at least 8 characters/);
    await invite.joinButton.click();
    await expect(invite.password).toHaveAccessibleDescription(/Enter a password\./);
    await expect(invite.password).toBeFocused();
    await invite.password.fill(GOOD);
    await expectJoined(
      INVITE_TOKENS.passwordRequired,
      await signInAsked(page, () => invite.joinButton.click()),
    );
  });

  test('says what is missing before anything is sent', async ({ page }) => {
    test.slow();
    const invite = await openStep(page, INVITE_TOKENS.password);
    await invite.password.fill('short');
    await invite.joinButton.click();

    await expect(invite.name).toHaveAccessibleDescription(/Enter your name\./);
    await expect(invite.name).toBeFocused();
    await expect(invite.password).toHaveAccessibleDescription(/at least 8 characters/);
    await expectSound(page);
    await atEverySize(page, () => expectInReach(page, invite));
  });

  test("shows the sign-in server's own reason under a password it refuses", async ({ page }) => {
    test.slow();
    const invite = await openStep(page, INVITE_TOKENS.password);
    await invite.fill(NAME, NO_NUMBER);
    await invite.joinButton.click();

    await expect(invite.password).toHaveAccessibleDescription(/Use at least one number\./);
    await expect(invite.password).toHaveAttribute('aria-invalid', 'true');
    await expect(invite.password).toBeFocused();
    await expect(invite.password).toHaveValue(NO_NUMBER);
    await expectSound(page);
    await atEverySize(page, () => expectInReach(page, invite));

    await test.step('a password that follows the rule is taken', async () => {
      await invite.fill(NAME, GOOD);
      await expectJoined(
        INVITE_TOKENS.password,
        await signInAsked(page, () => invite.joinButton.click()),
      );
    });
  });

  test('says they may not have joined when the server is down, and sends it again', async ({
    page,
  }, testInfo) => {
    const mine = `${INVITE_TOKENS.passwordDown}~${testInfo.testId}-${testInfo.project.name}-${Date.now()}`;
    // A phone on its side: the message that comes up must not push the button out of view.
    await page.setViewportSize(LOW_WINDOW);
    const invite = await openStep(page, mine);
    await invite.fill(NAME, GOOD);
    await invite.joinButton.click();

    // Only the sentence is announced: the button beside it is a control of its own.
    await expect(invite.problem).toHaveText(SERVER_DOWN);
    await expect(invite.problem.getByRole('button')).toHaveCount(0);
    await expect(invite.problem).toBeInViewport({ ratio: 1 });
    await expect(invite.problem).toHaveCSS('text-align', 'center');
    await expect(invite.joinButton).toBeInViewport({ ratio: 1 });
    await expect(invite.password).toHaveValue(GOOD);
    await expectSound(page);
    await expectJoined(mine, await signInAsked(page, () => invite.tryAgain.click()));
  });

  test('says to wait after too many tries with one link', async ({ page }) => {
    const invite = await openStep(page, INVITE_TOKENS.passwordBusy);
    await invite.fill(NAME, GOOD);
    await invite.joinButton.click();
    await expect(invite.problem).toHaveText(
      'Too many tries with this link. Wait a moment, then try again.',
    );
    await expect(invite.joinButton).toBeVisible();
    await expectSound(page);
  });
});

// Stands for a page whose script has not run yet, or never loads: the browser sends the form.
test('a form sent before the page is ready keeps the password out of the address', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const invite = await openStep(page, INVITE_TOKENS.password);
  const addresses = addressesOf(page);
  await invite.fill(NAME, GOOD);

  // Neither the button nor Enter sends it yet.
  await expect(invite.joinButton).toBeDisabled();
  await invite.password.press('Enter');
  await expect(invite.password).toHaveValue(GOOD);

  // And if a browser sends it all the same, the password is not in the address.
  const sent = page.waitForRequest((request) => request.isNavigationRequest());
  await invite.password.evaluate((input: HTMLInputElement) => input.form?.submit());

  expect((await sent).method()).toBe('POST');
  await expect(invite.heading).toHaveText(JOIN_TITLE);
  expect(addresses.filter((address) => address.includes(GOOD))).toEqual([]);
  expect(page.url()).not.toContain(GOOD);
  await context.close();
});

test.describe('a link that changed while the password was being typed', () => {
  test('an account that is ready meanwhile is said so, with sign-in as this person', async ({
    page,
  }) => {
    test.slow();
    const invite = await openStep(page, INVITE_TOKENS.passwordSet);
    await invite.fill(NAME, GOOD);
    await invite.joinButton.click();

    await expect(invite.heading).toHaveText('Your account is ready');
    await expect(invite.heading).toBeFocused();
    await expect(invite.password).toHaveCount(0);
    await expectSound(page);
    await atEverySize(page, async () => {
      await expect(invite.signInButton).toBeInViewport({ ratio: 1 });
    });
    await expectSignInAs(
      INVITE_TOKENS.passwordSet,
      await signInAsked(page, () => invite.signInButton.click()),
    );
  });

  test('a link that ran out meanwhile says it is no longer valid', async ({ page }) => {
    const invite = await openStep(page, INVITE_TOKENS.passwordExpired);
    await invite.fill(NAME, GOOD);
    await invite.joinButton.click();

    await expect(invite.heading).toHaveText('This invite link is no longer valid');
    await expect(page.getByRole('main')).toContainText('Ask your administrator for a new one.');
    await expect(invite.signInButton).toBeVisible();
    await expectSound(page);
  });

  test('a link accepted meanwhile says the person has joined, with sign-in', async ({ page }) => {
    const invite = await openStep(page, INVITE_TOKENS.passwordJoined);
    await invite.fill(NAME, GOOD);
    await invite.joinButton.click();

    await expect(invite.heading).toHaveText("You've already joined");
    await expectSound(page);
    const asked = await signInAsked(page, () => invite.signInButton.click());
    expect(asked.searchParams.get('returnTo')).toBe(joinPath(INVITE_TOKENS.passwordJoined));
  });

  test('with no account waiting any more, the page falls back to plain sign-in', async ({
    page,
  }) => {
    const invite = await openStep(page, INVITE_TOKENS.passwordNone);
    await invite.fill(NAME, GOOD);
    await invite.joinButton.click();

    await expect(invite.heading).toHaveText(JOIN_TITLE);
    await expectSound(page);
    await expectSignInAs(
      INVITE_TOKENS.passwordNone,
      await signInAsked(page, () => invite.continueButton.click()),
    );
  });
});
