import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { COURSE_IDS } from '../../../mock-api/courses';
import { AdminShellPage } from '../../../pages/admin-shell-page';

const PATH = '/admin/settings/outside-tools';
const TITLE = 'Courses for another LMS (LTI 1.3)';
const NAME = 'Partner campus';
const COURSE = 'Handling price objections';
const OTHER = 'https://campus.example.org';

test.skip(noMockApi, 'the courses for another LMS are made in the mock API');

const open = (page: Page) => new AdminShellPage(page).openShell(PATH);
const row = (page: Page) =>
  page.getByRole('list', { name: 'Courses for another LMS' }).getByRole('listitem');

async function choose(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${COURSE}, ${NAME}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function share(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Share a course' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name of the other LMS' }).fill(NAME);
  await dialog.getByRole('button', { name: /^Course/ }).click();
  await page.getByRole('combobox', { name: 'Search courses' }).fill(COURSE);
  await page.getByRole('option', { name: COURSE }).click();
  await dialog.getByRole('button', { name: 'Share course' }).click();
  await expect(dialog).toContainText('/launch');
}

test('a course is shared, set up with the other LMS, and ended', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await open(page);
  await expect(page.getByText('No courses shared yet')).toBeVisible();

  await test.step('share, which gives our addresses', async () => {
    await share(page);
    await expectNoA11yViolations(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
    await expect(row(page)).toContainText('Not ready. Set up the other LMS.');
  });

  await test.step('set up, with scores only when that is ticked', async () => {
    await choose(page, 'Set up');
    const dialog = page.getByRole('dialog');
    const field = (name: string) => dialog.getByRole('textbox', { name });
    const scores = dialog.getByRole('checkbox', { name: 'Send scores back' });
    await expect(scores).not.toBeChecked();
    await field('Issuer, or platform ID').fill(OTHER);
    await field('Client ID').fill('open-lms');
    await field('Deployment ID').fill('1');
    await field('Sign-in address').fill('not an address');
    await field('Token address').fill(`${OTHER}/token`);
    await field('Key address').fill(`${OTHER}/keys`);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Look at these again.');
    await field('Sign-in address').fill(`${OTHER}/auth`);
    await scores.check();
    await expectNoA11yViolations(page);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(row(page)).toContainText('Ready. Sends scores back');
  });

  await test.step('end', async () => {
    await choose(page, 'Remove');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Stop sharing' }).click();
    await expect(row(page)).toHaveCount(0);
  });
});

test('the card and its form fit every size', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  await open(page);
  await share(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await atEverySize(page, async () => {
    await expect(row(page)).toContainText(COURSE);
  });
  await choose(page, 'Set up');
  await atEverySize(page, async () => {
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeInViewport({
      ratio: 1,
    });
  });
});

test('there is no such card where outside tools are off', async ({ page, request, signInAs }) => {
  await controlOutsideTools(request, await signInAs('it-admin'), 'off');
  await open(page);
  await expect(page.getByText('Whoever runs your server can switch them on.')).toBeVisible();
  await expect(page.getByText(TITLE)).toHaveCount(0);
});

test('a way in that did not come from the other LMS says what to do', async ({ page }) => {
  await page.goto('/auth/problem?reason=other_lms');
  await expect(page.getByRole('heading', { name: 'The course did not open' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test.describe('somebody who comes from another LMS', () => {
  const AT = '/auth/lti/7c1d2a52-8f0e-4d5e-9a57-2f1f8f0c0a77';
  const ASKED = 'is signed in here';
  const isInCourse = (page: Page) =>
    expect(page).toHaveURL(new RegExp(`/courses/${COURSE_IDS.fire}$`));

  /** What the web app keeps once the other LMS has said who they are. */
  async function sent(context: BrowserContext, baseURL: string | undefined): Promise<void> {
    await context.addCookies([
      {
        name: 'lms_visit_waiting',
        value: `${COURSE_IDS.fire}.learner~${crypto.randomUUID()}`,
        domain: new URL(baseURL ?? '').hostname,
        path: AT,
      },
    ]);
  }

  test('goes straight to the course where nobody is signed in', async ({
    page,
    context,
    baseURL,
  }) => {
    await sent(context, baseURL);
    await page.goto(`${AT}/continue`);
    await isInCourse(page);
  });

  test('is asked before it changes who is signed in', async ({
    page,
    context,
    baseURL,
    signInAs,
  }) => {
    await signInAs('it-admin');
    await sent(context, baseURL);
    await page.goto(`${AT}/continue`);
    await expect(page.getByRole('heading', { name: ASKED })).toBeVisible();
    await expectNoA11yViolations(page);
    await atEverySize(page, async () => {
      await expect(page.getByRole('button', { name: 'Stay signed in' })).toBeInViewport();
    });
    await page.getByRole('button', { name: 'Sign out and open the course' }).click();
    await isInCourse(page);
  });
});
