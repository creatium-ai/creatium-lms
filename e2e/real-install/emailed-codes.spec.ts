import { expect, test, type Browser, type Page } from '@playwright/test';
import { InvitePage } from '../pages/invite-page';
import { inviteByMail, signUpWithEmail } from './parts/join';
import { codeIn } from './parts/mail';
import { enterCode, giveName, setUpCode } from './parts/people';
import { addToList } from './parts/roles';

// Runs on its own, after the install has been told to email sign-in codes (real-install.yml).
test.use({ baseURL: 'http://localhost:3000', trace: 'off', screenshot: 'off' });

/** Signs in from the usual page in a browser that knows nothing, with the last of `mails`. */
async function byCode(browser: Browser, email: string, mails: number): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/auth/sign-in?returnTo=/learner');
  await page.locator('#lms-email-code input[name=email]').fill(email);
  await page.locator('#lms-send-code').click();
  await page.locator('#lms-code-form input[name=code]').fill(await codeIn(email, mails));
  await page.locator('#lms-code-form [type=submit]').click();
  return page;
}

test('invited people come in without a password, and before they open the invite', async ({
  page,
  browser,
}) => {
  test.slow();
  await signUpWithEmail(page, 'Cedar Works', 'ruth.vale@example.test');
  await enterCode(page, await setUpCode(page));
  await expect(page).toHaveURL('/admin/setup');

  await test.step('a name is enough to join, and a code signs them in the next time', async () => {
    const email = 'ines.moor@example.test';
    const link = await inviteByMail(page, email);
    const joining = await (await browser.newContext()).newPage();
    const invited = new InvitePage(joining);
    await joining.goto(link);
    await expect(joining.getByLabel('Password (optional)')).toBeVisible();
    await invited.name.fill('Ines Moor');
    await invited.joinButton.click();
    await expect(joining).toHaveURL('/learner');
    await joining.context().close();

    const again = await byCode(browser, email, 2);
    await expect(again).toHaveURL('/learner');
    await again.context().close();
  });

  await test.step('a code lets in someone who never opened their invite', async () => {
    const email = 'paul.reed@example.test';
    await inviteByMail(page, email);
    const first = await byCode(browser, email, 2);
    // The LMS did not know their name, so it is asked for once.
    await giveName(first, { first: 'Paul', last: 'Reed' });
    await expect(first).toHaveURL('/learner');
    await first.context().close();
  });

  await test.step('the name an admin gave is already filled in', async () => {
    const who = { first: 'Nadia', last: 'Cole', email: 'nadia.cole@example.test' };
    await addToList(page, who);
    await inviteByMail(page, who.email);
    const first = await byCode(browser, who.email, 2);
    const name = first.getByRole('textbox', { name: 'Your name' });
    await expect(name).toHaveValue('Nadia Cole');
    // They only confirm it.
    await name.press('Enter');
    await expect(first).toHaveURL('/learner');
    await first.context().close();
  });

  await test.step('an invited admin still sets up an authenticator after the code', async () => {
    const email = 'gita.lane@example.test';
    await inviteByMail(page, email, 'Admin');
    const admin = await byCode(browser, email, 2);
    await expect(admin.locator('input[name=totp], input[name=firstName]')).toBeVisible();
    await expect(admin).not.toHaveURL(/localhost:3000/);
    await admin.context().close();
  });
});
