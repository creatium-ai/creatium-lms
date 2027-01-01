import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { classroomFor } from '../../../helpers/classroom-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const SETTINGS = '/admin/settings/meetings';
const ADDRESS = 'https://meet.example.org/bigbluebutton';
// Made up. The mock API refuses a secret that ends in 0000 when it is checked.
const SECRET = 'made-up-secret-0001';
const LESSON = itemId('session', 1);
const PATH = `/courses/${MODULE_COURSES.session}/items/${LESSON}`;

test('an admin connects a meeting server and plans a date in its room', async ({
  page,
  signInAs,
  request,
}) => {
  const token = await signInAs('admin');
  const main = page.getByRole('main');
  const button = (name: string) => main.getByRole('button', { name });

  await test.step('a wrong secret is found before it is saved', async () => {
    await page.goto(SETTINGS);
    await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
    await main.getByLabel('Server address').fill(ADDRESS);
    await main.getByLabel('Secret', { exact: true }).fill('made-up-secret-0000');
    await button('Check connection').click();
    await expect(main.getByRole('alert')).toContainText('does not accept this secret');
    await expectNoA11yViolations(page);
  });

  await test.step('the secret is never on the page again', async () => {
    await main.getByLabel('Secret', { exact: true }).fill(SECRET);
    await button('Save').click();
    await expect(button('Replace secret')).toBeVisible();
    await page.reload();
    await expect(main.getByText(ADDRESS, { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain(SECRET);
    await expectNoHorizontalOverflow(page);
  });

  await test.step('a date needs no link then', async () => {
    const courses = new CoursesPage(page);
    await classroomFor(request, token, COURSES.divided);
    await courses.open(`${REPORT_PATH}/${COURSES.divided}`);
    const sessions = courses.main.getByRole('region', { name: 'Classroom sessions' });
    await sessions.getByRole('button', { name: 'Add date' }).click();
    await courses.dialogField('Starts').fill('2090-05-04T10:00');
    await courses.dialog.getByRole('switch', { name: 'Online, in our meeting room' }).click();
    await expect(courses.dialogField('Online link')).toHaveCount(0);
    await expectNoA11yViolations(page);
    await courses.dialogButton('Add date').click();
    await sessions.getByRole('button', { name: /Online\. 0 signed up/ }).click();
    await expect(courses.dialog.getByText(/from 15 minutes before the start/)).toBeVisible();
  });
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner goes into the meeting room in a tab of its own, in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    await page
      .context()
      .route('https://meet.example.org/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<h1>The room</h1>' }),
      );
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('session-learner');
    await learner.open(PATH);
    await expect(learner.main.getByText('8 places left')).toBeVisible();
    await change(request, token, { action: 'open-room', itemId: LESSON });
    await learner.open(PATH);
    await expect(learner.button('Join online')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);

    const opened = page.waitForEvent('popup');
    await learner.button('Join online').click();
    await expect((await opened).getByRole('heading', { name: 'The room' })).toBeVisible();
    await expect(learner.main.getByText('You are signed up')).toBeVisible();
  });
}
