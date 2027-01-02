import { LEARNER_THEMES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations, untilStill } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const COURSE = MODULE_COURSES.onSite;
const LINE = 'Renewing your certificate';
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const dayIn = (days: number): string =>
  new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.now() + days * 86_400_000));

for (const theme of LEARNER_THEMES) {
  test(`a certificate near its end is renewed by taking the course again: ${theme}`, async ({
    page,
    context,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('admin'), theme);
    const token = await signInAs('modules-path-learner');
    await change(request, token, { action: 'certificate-ends', courseId: COURSE, count: 20 });
    const learner = new LearnerModulesPage(page);
    const looksRight = async () => {
      for (const size of [PHONE, DESKTOP]) {
        await page.setViewportSize(size);
        await untilStill(page);
        await expectNoHorizontalOverflow(page);
        await expectNoA11yViolations(page);
      }
    };

    await test.step('the finished course says when it expires, and asks once', async () => {
      await learner.openCourse(COURSE);
      await expect(learner.main).toContainText(`Expires on ${dayIn(20)}`);
      await looksRight();
      const question = page.getByRole('alertdialog', { name: 'Renew your certificate?' });
      // Opened at each size: a look may draw its page anew when the window changes between them.
      for (const size of [PHONE, DESKTOP]) {
        await page.setViewportSize(size);
        await learner.button('Renew').click();
        await expect(question).toContainText(`stays valid until ${dayIn(20)}`);
        await untilStill(page);
        await expectNoHorizontalOverflow(page);
        await expectNoA11yViolations(page);
        await question.getByRole('button', { name: 'Cancel' }).click();
        await expect(question).toHaveCount(0);
      }
      await learner.button('Renew').click();
      await question.getByRole('button', { name: 'Renew' }).click();
    });

    await test.step('the course is to do again, with the certificate still there', async () => {
      await expect(learner.main.getByText(LINE)).toBeVisible();
      await expect(learner.button('Renew')).toHaveCount(0);
      await expect(learner.button('Certificate')).toBeVisible();
      await looksRight();
    });

    await test.step('finishing it gives the new certificate', async () => {
      for (const place of [1, 2]) {
        await learner.open(`/courses/${COURSE}/items/${itemId('onSite', place)}`);
        const [tab] = await Promise.all([
          context.waitForEvent('page'),
          learner.button(/^Open the page/).click(),
        ]);
        await tab.close();
        await expect(
          learner.main.getByRole('status').filter({ hasText: /ompleted/ }),
        ).toBeVisible();
      }
      await learner.openCourse(COURSE);
      await expect(learner.main.getByText(LINE)).toHaveCount(0);
      await expect(learner.main).toContainText(`Expires on ${dayIn(385)}`);
      await expect(learner.button('Renew')).toHaveCount(0);
    });
  });
}

for (const theme of LEARNER_THEMES) {
  test(`who leaves the team keeps the finished course, with nothing to renew: ${theme}`, async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    // The renewal that is refused below.
    const page = await pageExpecting([/HTTP 409: .*\/certificate\/renewal/, /status of 409/]);
    await pickTheme(request, await signInAs('admin'), theme);
    const token = await signInAs('modules-path-learner');
    await change(request, token, { action: 'certificate-ends', courseId: COURSE, count: 20 });
    const learner = new LearnerModulesPage(page);
    await learner.openCourse(COURSE);
    await expect(learner.button('Renew')).toBeVisible();

    await change(request, token, { action: 'end-assignment', courseId: COURSE });

    await test.step('a page that was open says why', async () => {
      await learner.button('Renew').click();
      const question = page.getByRole('alertdialog', { name: 'Renew your certificate?' });
      await question.getByRole('button', { name: 'Renew' }).click();
      await expect(question.getByRole('alert')).toContainText('no longer assigned to you');
      await question.getByRole('button', { name: 'Cancel' }).click();
    });

    for (const size of [PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await learner.openCourse(COURSE);
      await expect(learner.button('Certificate')).toBeVisible();
      await expect(learner.main).toContainText(`Expires on ${dayIn(20)}`);
      await expect(learner.button('Renew')).toHaveCount(0);
      await untilStill(page);
      await expectNoHorizontalOverflow(page);
      await expectNoA11yViolations(page);
    }
  });
}
