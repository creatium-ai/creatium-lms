import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { COMMUNITY, reply, turnOn, write } from '../../../helpers/community';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

const DISCUSSION = `/courses/${MODULE_COURSES.onboarding}/discussion`;
const QUESTION = 'How do I swap a shift?';
const BAD = 'Buy my old phone!';
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

/** Opens a page anew, so nothing of the work before is in the picture. */
async function open(page: Page, path: string, title: string): Promise<void> {
  await page.goto(path);
  await expect(heading(page, title)).toBeVisible();
}

async function report(page: Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Report' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Report' }).click();
  await expect(page.getByText('Reported. An admin will look at it.')).toBeVisible();
}

for (const theme of ['atlas', 'paper'] as const) {
  test(`pictures of Community in ${theme}`, async ({ page, request, signInAs }) => {
    test.slow();
    await pickTheme(request, await signInAs('it-admin'), theme);
    await turnOn(page);
    await takePicture(page, `settings-${theme}`);

    await signInAs('modules-learner');
    await open(page, COMMUNITY, 'Community');
    await expect(page.getByText(/Nothing here yet/)).toBeVisible();
    await takePicture(page, `empty-${theme}`);
    await write(page, 'What does lesson two mean by a handover?', 'I read it twice.', DISCUSSION);
    await write(page, 'Is there a test at the end?', 'And how long does it take?', DISCUSSION);
    await open(page, DISCUSSION, 'Discussion');
    await takePicture(page, `course-${theme}`);
    await write(page, 'The new coffee machine is in the kitchen', 'Press the green button twice.');

    await signInAs('learner');
    await write(
      page,
      QUESTION,
      'I work on Friday and need Monday.\nThe rules: https://example.test',
    );
    const post = new URL(page.url()).pathname;

    await signInAs('author');
    await open(page, post, QUESTION);
    await reply(page, 'Ask somebody who works on Monday, then tell your manager. Both say yes.');
    await reply(page, BAD);
    await write(page, 'Tip: every lesson has a place for your notes', 'They stay with the lesson.');

    await signInAs('modules-learner');
    await open(page, post, QUESTION);
    await reply(page, 'I can take your Friday.');

    await signInAs('learner');
    await open(page, COMMUNITY, 'Community');
    await takePicture(page, `list-${theme}`);
    await open(page, post, QUESTION);
    await takePicture(page, `post-${theme}`);
    // The second reply is the one to report.
    const bad = page.getByRole('article').filter({ hasText: BAD });
    await bad.getByRole('button', { name: 'Actions for Mara Voss' }).click();
    await report(page);

    await signInAs('it-admin');
    await open(page, COMMUNITY, 'Community');
    await expect(page.getByRole('region', { name: 'Reported' }).getByText(BAD)).toBeVisible();
    await takePicture(page, `report-${theme}`);
  });
}
