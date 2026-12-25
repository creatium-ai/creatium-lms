import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { signInAsked } from '../../../helpers/sign-in-asked';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { INVITE_TOKENS } from '../../../mock-api/invite-tokens';
import { InvitePage, joinPath } from '../../../pages/invite-page';

const PERSON = { email: 'mira.costa@example.org' };
const ACCOUNTS = [
  ['has its password', INVITE_TOKENS.ready],
  ['is not made by this install', INVITE_TOKENS.none],
] as const;

test.describe('the page behind a link whose account needs no password here', () => {
  for (const [what, token] of ACCOUNTS) {
    test(`is the page as it was when the account ${what}`, async ({ page }) => {
      const invite = new InvitePage(page);
      await invite.openLink(token);

      await expect(invite.heading).toHaveText('Join Harbour Training');
      await expect(page.getByRole('button')).toHaveCount(1);
      await expect(page.locator('input[type="password"]')).toHaveCount(0);
      await expectSound(page);
      const asked = await signInAsked(page, () => invite.continueButton.click());
      expect(asked.searchParams.get('returnTo')).toBe(joinPath(token));
      expect(asked.searchParams.get('email')).toBe(PERSON.email);
    });
  }
});

test.describe('a link the person already came in through', () => {
  test('says they have joined, and the one button goes to sign-in', async ({ page, isMobile }) => {
    test.slow();
    const invite = new InvitePage(page);
    const response = await invite.openLink(INVITE_TOKENS.joined);
    expect(response?.status()).toBe(200);

    await expect(invite.heading).toHaveText("You've already joined");
    await expect(page.getByRole('main')).not.toContainText('Ask your administrator');
    await expect(page.getByRole('button')).toHaveCount(1);
    if (isMobile) {
      await expectTouchTarget(invite.signInButton, 'sign in');
    }
    await expectSound(page);
    await atEverySize(page, async () => {
      await expect(invite.signInButton).toBeInViewport({ ratio: 1 });
    });
    const asked = await signInAsked(page, () => invite.signInButton.click());
    expect(asked.searchParams.get('returnTo')).toBe(joinPath(INVITE_TOKENS.joined));
    expect(asked.searchParams.has('email')).toBe(false);
  });

  test('works with JavaScript off', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    const invite = new InvitePage(page);
    await invite.openLink(INVITE_TOKENS.joined);
    await expect(invite.heading).toHaveText("You've already joined");
    const asked = await signInAsked(page, () => invite.signInButton.click());
    expect(asked.searchParams.get('returnTo')).toBe(joinPath(INVITE_TOKENS.joined));
    await context.close();
  });
});

test.describe('an invite from a company with its own address', () => {
  const COMPANY = 'North School';

  for (const address of ['north-school', '']) {
    test(`has its name and photo at ${address || 'the plain address'}`, async ({ page }) => {
      const invite = new InvitePage(page);
      await invite.openLink(INVITE_TOKENS.company, address);

      await expect(invite.heading).toHaveText(`Join ${COMPANY}`);
      await expect(page.getByRole('main').getByText(COMPANY, { exact: true })).toBeVisible();
      await expect(page.getByRole('main')).toHaveAttribute(
        'style',
        /learner-api\/companies\/north-school\/sign-in/,
      );
      await expectSound(page);
    });
  }

  test('never puts one company over an invite from another', async ({ page }) => {
    const invite = new InvitePage(page);
    await invite.openLink(INVITE_TOKENS.password, 'north-school');
    await expect(invite.heading).toHaveText('Join Harbour Training');
    await expect(page.getByRole('main')).not.toContainText(COMPANY);
  });
});
