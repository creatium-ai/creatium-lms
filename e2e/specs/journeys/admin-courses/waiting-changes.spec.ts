import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { chooseAssistants } from '../../../helpers/mcp-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { askFor, NEW_DETAILS, NEW_PAGE, OUTDATED } from '../../../helpers/waiting-changes';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';
import { WaitingChangesPage } from '../../../pages/waiting-changes-page';

const LIVE = COURSES.manyModules;
const TITLE = 'Everything about the product';
const NEW_TITLE = 'The product in one week';

test.skip(noMockApi, 'signs in through the mock API');

test('an author sees old and new of what an assistant asked for, and applies it', async ({
  page,
  request,
  signInAs,
}) => {
  const waiting = new WaitingChangesPage(page);
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  await askFor(request, token, LIVE, NEW_DETAILS, NEW_PAGE);
  await courses.openCourse(LIVE);

  await test.step('the page says what waits, and nothing has changed', async () => {
    await expect(waiting.card).toHaveAccessibleName('2 changes are waiting');
    await expect(waiting.rows).toHaveCount(2);
    await expect(waiting.card.getByRole('button', { name: /Apply|Discard/ })).toHaveCount(0);
    await expect(courses.heading(TITLE)).toBeVisible();
    await expectSound(page);
  });

  await test.step('old and new stand beside each other', async () => {
    await waiting.see('change the details');
    await expect(waiting.side('Title', 'Now')).toContainText(TITLE);
    await expect(waiting.side('Title', 'With this change')).toContainText(NEW_TITLE);
    await expectSound(page);
  });

  await test.step('Apply changes the course, says so and leaves the other one', async () => {
    await waiting.button('Apply').click();
    await expect(waiting.said).toHaveText(/The change is applied/);
    await expect(waiting.said).toBeFocused();
    await expect(courses.heading(NEW_TITLE)).toBeVisible();
    await expect(waiting.card).toHaveAccessibleName('1 change is waiting');
    await expectSound(page);
  });
});

test('one that is discarded leaves the course as it was', async ({ page, request, signInAs }) => {
  const waiting = new WaitingChangesPage(page);
  const courses = new CoursesPage(page);
  await askFor(request, await signInAs('author'), LIVE, NEW_DETAILS);
  await courses.openCourse(LIVE);
  await waiting.see('change the details');
  await waiting.button('Discard').click();
  await expect(waiting.said).toHaveText(/The change is discarded/);
  await expect(waiting.card).toHaveCount(0);
  await expect(courses.heading(TITLE)).toBeVisible();
});

test('one that no longer fits the course can only be discarded', async ({
  page,
  request,
  signInAs,
}) => {
  const waiting = new WaitingChangesPage(page);
  await askFor(request, await signInAs('author'), LIVE, OUTDATED);
  await new CoursesPage(page).openCourse(LIVE);
  await waiting.see('add the module');
  await expect(waiting.dialog.getByText(/no longer fits/)).toBeVisible();
  await expect(waiting.button('Apply')).toHaveCount(0);
  await expectSound(page);
  await waiting.button('Discard').click();
  await expect(waiting.card).toHaveCount(0);
});

test('a person still decides while assistants are off, with the keyboard too', async ({
  page,
  request,
  signInAs,
}) => {
  const waiting = new WaitingChangesPage(page);
  const token = await signInAs('author');
  await chooseAssistants(request, token, { enabled: false });
  await askFor(request, token, LIVE, NEW_DETAILS);
  await new CoursesPage(page).openCourse(LIVE);
  const see = waiting.card.getByRole('button', { name: 'See what changed' });
  await expect(async () => {
    await see.press('Enter');
    await expect(waiting.dialog).toBeVisible({ timeout: 500 });
  }).toPass();

  await test.step('only looking at it decides nothing', async () => {
    await page.keyboard.press('Escape');
    await expect(waiting.dialog).toBeHidden();
    await expect(see).toBeFocused();
    const log = await courseRequests(request, token);
    expect(log.filter((line) => /apply|discard/.test(line))).toEqual([]);
  });

  await see.press('Enter');
  await waiting.button('Apply').press('Enter');
  await expect(waiting.said).toHaveText(/The change is applied/);
});

test('the card and a rewritten page fit every window', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own window size');
  test.slow();
  const waiting = new WaitingChangesPage(page);
  const long = { ...NEW_PAGE, name: 'Donaudampfschifffahrtsgesellschaft'.repeat(3) };
  await askFor(request, await signInAs('author'), LIVE, NEW_DETAILS, long);
  await new CoursesPage(page).openCourse(LIVE);
  await atEverySize(page, () => expect(waiting.rows).toHaveCount(2));
  await waiting.see('rewrite the lesson');
  await atEverySize(page, async () => {
    await expect(waiting.button('Apply')).toBeInViewport({ ratio: 1 });
    await expect(waiting.button('Discard')).toBeInViewport({ ratio: 1 });
  });
});
