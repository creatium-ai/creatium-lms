import { LEARNER_THEMES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/test';
import {
  button,
  choose,
  COMMUNITY,
  expectEmpty,
  expectFine,
  press,
  reply,
  turnOn,
  write,
} from '../../../helpers/community';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectInlineTargets, expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const BAD = 'Buy my old phone!';
const QUESTION = 'How do I swap a shift?';

test('people ask and answer, and an admin removes what was reported', async ({
  page,
  signInAs,
  isMobile,
}) => {
  await signInAs('learner');
  await page.goto('/learner');
  await expect(page.getByRole('link', { name: 'Community' })).toHaveCount(0);

  await signInAs('it-admin');
  await turnOn(page);
  await expectFine(page);

  await signInAs('learner');
  await page.goto('/learner');
  await page.getByRole('link', { name: 'Community' }).click();
  await expectEmpty(page);
  await expectFine(page);
  await write(page, QUESTION, 'I read https://example.test/shifts already.');
  const address = page.getByRole('link', { name: 'https://example.test/shifts' });
  await expect(address).toBeVisible();
  await expectInlineTargets(address);

  await signInAs('author');
  await page.goto(COMMUNITY);
  await page.getByRole('link', { name: QUESTION }).click();
  await reply(page, BAD);

  await signInAs('learner');
  await page.goto(COMMUNITY);
  await page.getByRole('link', { name: /1 reply/ }).click();
  const actions = button(page, 'Actions for Mara Voss');
  if (isMobile) {
    await expectTouchTarget(actions, 'Actions');
  }
  await actions.click();
  await page.getByRole('menuitem', { name: 'Report' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question.getByRole('button')).toHaveText(['Cancel', 'Report']);
  await expectFine(page, '[role="alertdialog"]');
  await question.getByRole('button', { name: 'Report' }).click();
  await expect(page.getByText('Reported. An admin will look at it.')).toBeVisible();
  await expectFine(page);

  await signInAs('it-admin');
  await page.goto(COMMUNITY);
  const reported = page.getByRole('region', { name: 'Reported' });
  await expect(reported.getByText(BAD)).toBeVisible();
  await expectFine(page);
  const sure = page.getByRole('alertdialog');
  await press(reported.getByRole('button', { name: 'Remove' }), sure);
  await expect(sure.getByRole('button')).toHaveText(['Cancel', 'Remove']);
  await sure.getByRole('button', { name: 'Remove' }).click();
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
  await expectFine(page);
  await write(page, QUESTION, 'The second lesson does not say.', `${course}/discussion`);
  await page.getByRole('link', { name: 'Back to Discussion' }).click();
  await expect(page.getByRole('link', { name: QUESTION })).toBeVisible();
  await page.goto(COMMUNITY);
  await expectEmpty(page);

  await signInAs('author');
  const courses = new CoursesPage(page);
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Discussion' });
  await expect(card.getByRole('link', { name: 'Open' })).toBeVisible();
  await card.getByRole('switch').click();
  await expect(card.getByRole('switch')).not.toBeChecked();
  await expect(card.getByRole('link', { name: 'Open' })).toHaveCount(0);
  await expectFine(page, '[role="group"][aria-label="Discussion"]');
});

for (const theme of LEARNER_THEMES) {
  test(`what its writer deleted after a report waits for an admin in ${theme}`, async ({
    page,
    request,
    signInAs,
    isMobile,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await pickTheme(request, await signInAs('it-admin'), theme);
    await turnOn(page);
    await signInAs('author');
    await write(page, QUESTION, BAD);
    const post = new URL(page.url()).pathname;

    await signInAs('learner');
    await page.goto(post);
    await choose(page, 'Report');

    await signInAs('author');
    await page.goto(post);
    await choose(page, 'Delete');
    await expectEmpty(page);
    await expect(page.getByText(BAD)).toHaveCount(0);

    await signInAs('learner');
    await page.goto(COMMUNITY);
    await expectEmpty(page);

    await signInAs('it-admin');
    await page.goto(COMMUNITY);
    const reported = page.getByRole('region', { name: 'Reported' });
    await expect(reported.getByText(BAD)).toBeVisible();
    await expect(reported.getByText('Deleted by its writer')).toBeVisible();
    await expect(reported.getByRole('link')).toHaveCount(0);
    await expect(reported.getByRole('button')).toHaveText(['Done']);
    if (isMobile) {
      await expectTouchTarget(reported.getByRole('button'), 'Done');
    }
    await expectFine(page);
    await reported.getByRole('button').click();
    await expect(reported).toHaveCount(0);
    await expect(page.getByText(BAD)).toHaveCount(0);
  });

  test(`Community fits a phone in ${theme}`, async ({ page, request, signInAs }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await pickTheme(request, await signInAs('it-admin'), theme);
    await turnOn(page);
    await signInAs('learner');
    await write(page, 'A-title-without-any-space-'.repeat(4), 'A-long-word-'.repeat(20));
    await reply(page, 'Another-long-word-'.repeat(15));
    await expectFine(page);
    await page.goto(COMMUNITY);
    await expectFine(page);
  });
}
