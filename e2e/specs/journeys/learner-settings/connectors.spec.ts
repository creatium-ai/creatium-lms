import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

test.describe('Connectors in Settings', () => {
  test('a learner connects their own account, sees it, and disconnects it', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open();

    await test.step('is reached from the account menu', async () => {
      await page.getByRole('banner').locator('summary').click();
      await page.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
      await expect(learner.heading('Settings')).toBeVisible();
      await expect(learner.main.getByRole('button', { name: /^Connect / })).toHaveCount(10);
      await expect(learner.main.getByText(/coaches and roleplays may use the names/)).toBeVisible();
    });
    await test.step('goes to the provider and comes back connected', async () => {
      const connect = learner.button('Connect Google Drive');
      await expectTouchTarget(connect, 'Connect');
      await connect.click();
      const news = learner.main.getByText('Google Drive is connected.');
      await expect(news).toBeVisible();
      await expect(page).toHaveURL(/\/settings$/);
      await page.reload();
      await expect(learner.button('Disconnect Google Drive')).toBeVisible();
      await expect(news).toHaveCount(0);
      await expect(learner.main.getByText(/42 names kept/)).toHaveCount(0);
      // Exact: "Disconnect Google Drive" is a button too.
      const more = learner.main.getByRole('button', { name: 'Google Drive', exact: true });
      await expectTouchTarget(more, 'What is read');
      await more.click();
      await expect(learner.main.getByText(/42 names kept/)).toBeVisible();
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
    });
    await test.step('lets coaches use what is read, until it is turned off', async () => {
      const coaches = learner.main.getByRole('switch', { name: /Coaches and roleplays may use/ });
      await expect(coaches).toBeChecked();
      const readAgain = page.waitForResponse(/\/learner-api\/me\/connectors$/);
      await coaches.click();
      await expect(learner.main.getByText(/no longer use Google Drive/)).toBeVisible();
      await expect(coaches).not.toBeChecked();
      await (await readAgain).finished();
      await expect(learner.main.getByText(/shown to you only/)).toBeVisible();
      await expectNoA11yViolations(page);
      await page.reload();
      await learner.main.getByRole('button', { name: 'Google Drive', exact: true }).click();
      await expect(coaches).not.toBeChecked();
    });
    await test.step('disconnects after a question, and focus stays on the button', async () => {
      await learner.button('Disconnect Google Drive').click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectNoA11yViolations(page);
      // The page asks for the accounts again after this. A reload before that ends would cut it off.
      const readAgain = page.waitForResponse(/\/learner-api\/me\/connectors$/);
      await page.getByRole('alertdialog').getByRole('button', { name: 'Disconnect' }).click();
      await expect(learner.main.getByText('Google Drive is disconnected.')).toBeVisible();
      await expect(learner.button('Connect Google Drive')).toBeFocused();
      await (await readAgain).finished();
      await page.reload();
      await expect(learner.button('Connect Google Drive')).toBeVisible();
    });
  });

  test('a sign-in the learner declined connects nothing and says so', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open('/connections/return?error=access_denied&state=x');
    await expect(learner.heading('Your account is not connected')).toBeVisible();
    await expectNoA11yViolations(page);
    await learner.link('Back to Settings').click();
    await expect(learner.button('Connect Google Drive')).toBeVisible();
  });

  test('an answer nobody asked for is refused', async ({ pageExpecting, signInAs }) => {
    const page = await pageExpecting([/400/]);
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.open('/connections/return?state=made-up&code=allowed');
    await expect(learner.main.getByText(/was not finished, or took too long/)).toBeVisible();
  });
});
