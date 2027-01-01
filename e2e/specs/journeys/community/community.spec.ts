import { LEARNER_THEMES } from '@open-lms/contracts';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const COMMUNITY = '/community';
const BAD = 'Buy my old phone!';
const QUESTION = 'How do I swap a shift?';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function expectSound(page: Page): Promise<void> {
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
}

async function turnOn(page: Page): Promise<void> {
  await page.goto('/admin/settings/community');
  await page.getByRole('switch', { name: 'Community' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('switch', { name: 'Community' })).toBeChecked();
}

async function write(page: Page, title: string, text: string, space = COMMUNITY): Promise<void> {
  await page.goto(space);
  await button(page, 'New post').click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('textbox', { name: 'Text' }).fill(text);
  await button(page, 'Post').click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

async function reply(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Your reply' }).fill(text);
  await button(page, 'Reply').click();
  await expect(page.getByRole('main').getByText(text)).toBeVisible();
}

test('people ask and answer, and an admin removes what was reported', async ({
  page,
  signInAs,
}) => {
  await signInAs('learner');
  await page.goto('/learner');
  await expect(page.getByRole('link', { name: 'Community' })).toHaveCount(0);

  await signInAs('it-admin');
  await turnOn(page);
  await expectSound(page);

  await signInAs('learner');
  await page.goto('/learner');
  await page.getByRole('link', { name: 'Community' }).click();
  await expect(page.getByText(/Nothing here yet/)).toBeVisible();
  await expectSound(page);
  await write(page, QUESTION, 'I read https://example.test/shifts already.');
  await expect(page.getByRole('link', { name: 'https://example.test/shifts' })).toBeVisible();

  await signInAs('author');
  await page.goto(COMMUNITY);
  await page.getByRole('link', { name: QUESTION }).click();
  await reply(page, BAD);

  await signInAs('learner');
  await page.goto(COMMUNITY);
  await page.getByRole('link', { name: /1 reply/ }).click();
  await button(page, 'Actions for Mara Voss').click();
  await page.getByRole('menuitem', { name: 'Report' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Report' }).click();
  await expect(page.getByText('Reported. An admin will look at it.')).toBeVisible();
  await expectSound(page);

  await signInAs('it-admin');
  await page.goto(COMMUNITY);
  const reported = page.getByRole('region', { name: 'Reported' });
  await expect(reported.getByText(BAD)).toBeVisible();
  await expectSound(page);
  await reported.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(reported).toHaveCount(0);
  await expect(page.getByRole('link', { name: /No replies/ })).toBeVisible();
});

test('a course has a discussion, until an author turns it off', async ({ page, signInAs }) => {
  const course = `/courses/${MODULE_COURSES.onboarding}`;
  await signInAs('it-admin');
  await turnOn(page);

  await signInAs('modules-learner');
  await page.goto(course);
  await page.getByRole('link', { name: 'Discussion', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Discussion' })).toBeVisible();
  await expectSound(page);
  await write(page, QUESTION, 'The second lesson does not say.', `${course}/discussion`);
  await page.getByRole('link', { name: 'Back to Discussion' }).click();
  await expect(page.getByRole('link', { name: QUESTION })).toBeVisible();
  await page.goto(COMMUNITY);
  await expect(page.getByText(/Nothing here yet/)).toBeVisible();

  await signInAs('author');
  const courses = new CoursesPage(page);
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Discussion' });
  await expect(card.getByRole('link', { name: 'Open' })).toBeVisible();
  await card.getByRole('switch').click();
  await expect(card.getByRole('switch')).not.toBeChecked();
  await expect(card.getByRole('link', { name: 'Open' })).toHaveCount(0);
  await expectSound(page);
});

for (const theme of LEARNER_THEMES) {
  test(`Community fits a phone in ${theme}`, async ({ page, request, signInAs }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await pickTheme(request, await signInAs('it-admin'), theme);
    await turnOn(page);
    await signInAs('learner');
    await write(page, 'A-title-without-any-space-'.repeat(4), 'A-long-word-'.repeat(20));
    await reply(page, 'Another-long-word-'.repeat(15));
    await expectSound(page);
    await page.goto(COMMUNITY);
    await expectSound(page);
  });
}
