import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { change, stored } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { BUSY_COURSES, COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const DOUBT = 'Your choice may not be saved. It counts for this visit.';
const NOT_SAVED = [
  /^HTTP 500: .*\/me\/active-course$/,
  /^console error: Failed to load resource: .* status of 500 /,
];

type SignIn = () => Promise<string>;

/** Signs out by forgetting the sign-in, and in again: the pages then open without a choice. */
async function signInAgain(page: Page, signIn: SignIn): Promise<void> {
  await page.context().clearCookies();
  await page.goto('about:blank');
  await signIn();
}

/** Room draws the active course on its own, above the list. The other looks mark it in the list. */
const activeIn = (page: Page): Locator =>
  page
    .getByRole('region', { name: 'Active course' })
    .or(page.getByRole('main').locator('[data-course][aria-current="true"]'));

/** Wait for the whole save before signing out. Headers can arrive while the body is in flight. */
async function saved(page: Page): Promise<void> {
  const response = await page.waitForResponse(
    (answer) => answer.request().method() === 'POST' && answer.url().endsWith('/me/active-course'),
  );
  expect(response.ok()).toBe(true);
  expect(await response.finished()).toBeNull();
}

/** Makes the first course that is not the active one active, and says which one it was. */
async function pickAnother(page: Page, learner: LearnerPage): Promise<string> {
  const pick = learner.button(/^Make active: /).first();
  const title = ((await pick.getAttribute('aria-label')) ?? '').replace('Make active: ', '');
  await Promise.all([saved(page), pick.click()]);
  await expect(activeIn(page)).toContainText(title);
  return title;
}

/** How often this learner's choice was sent to the API. */
const choicesSaved = async (request: APIRequestContext, token: string): Promise<number> =>
  (await stored(request, token, COURSE_IDS.lifting)).calls.choice;

/** Read the account directly, independent of the current URL and browser storage. */
async function expectAccountChoice(page: Page, activeCourseId: string): Promise<void> {
  const account = await page.request.get('/learner-api/me/courses');
  expect(account.ok()).toBe(true);
  expect(await account.json()).toMatchObject({ activeCourseId });
}

test.describe('the active course in the account', () => {
  for (const look of ['paper', 'studio', 'atlas'] as const) {
    test(`is the same after signing in again, in ${look}`, async ({ page, request, signInAs }) => {
      await pickTheme(request, await signInAs('it-admin'), look);
      const signIn: SignIn = () => signInAs('modules-learner');
      const learner = new LearnerPage(page);
      await signIn();
      await learner.open();
      const title = await pickAnother(page, learner);

      await signInAgain(page, signIn);
      await learner.open();
      await expect(activeIn(page)).toContainText(title);
      // The home of Room shows all courses, and none of them as the active one.
      if (look !== 'studio') {
        await learner.open('/learner');
        await expect(activeIn(page)).toContainText(title);
      }
    });
  }

  test('is kept when it is picked on the home', async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), 'paper');
    const signIn: SignIn = () => signInAs('modules-learner');
    await signIn();
    await page.goto('/learner');
    await page.getByRole('button', { name: 'Change course' }).click();
    const firstDay = activeIn(page).getByRole('link', { name: /^Your first day/ });
    await Promise.all([saved(page), firstDay.click()]);
    await expect(activeIn(page).getByRole('heading', { name: 'Your first day' })).toBeVisible();

    await signInAgain(page, signIn);
    await page.goto('/learner');
    await expect(activeIn(page).getByRole('heading', { name: 'Your first day' })).toBeVisible();
  });

  test('is found again when it is not among the first courses', async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), 'paper');
    const signIn: SignIn = () => signInAs('busy-learner');
    const learner = new LearnerPage(page);
    const last = `Toolbox talk ${BUSY_COURSES}`;
    await signIn();
    await learner.open();
    await expect(learner.courseLink(last)).toHaveCount(0);
    await learner.button('Show more courses').click();
    await Promise.all([saved(page), learner.button(`Make active: ${last}`).click()]);
    await expect(learner.activeCourse).toContainText(last);

    await signInAgain(page, signIn);
    await learner.open();
    await expect(learner.activeCourse).toContainText(last);
    await learner.open('/learner');
    await expect(activeIn(page).getByRole('heading', { name: last })).toBeVisible();
  });

  test('is the last one picked, also from two tabs', async ({ page, context, signInAs }) => {
    const signIn: SignIn = () => signInAs('learner');
    await signIn();
    const other = await context.newPage();
    const [here, there] = [new LearnerPage(page), new LearnerPage(other)];
    await Promise.all([here.open(), there.open()]);
    await Promise.all([saved(page), here.button('Make active: Lifting safely').click()]);
    await Promise.all([saved(other), there.button('Make active: Code of conduct').click()]);

    await signInAgain(page, signIn);
    await here.open();
    await expect(activeIn(page)).toContainText('Code of conduct');
  });

  test('is as if none was picked once the person is taken out of it', async ({
    page,
    request,
    signInAs,
  }) => {
    const signIn: SignIn = () => signInAs('learner');
    const token = await signIn();
    const learner = new LearnerPage(page);
    await learner.open();
    await Promise.all([saved(page), learner.button('Make active: Lifting safely').click()]);
    await expect.poll(() => choicesSaved(request, token)).toBe(1);
    await change(request, token, { action: 'remove', courseId: COURSE_IDS.lifting });

    await signInAgain(page, signIn);
    await learner.open();
    await expect(activeIn(page)).toContainText('Fire safety basics');
  });

  test('stays for this visit when it cannot be saved, and says so quietly', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const signIn: SignIn = () => signInAs('learner');
    const token = await signIn();
    await change(request, token, { action: 'fail-choices', count: 1 });
    const page = await pageExpecting(NOT_SAVED);
    const learner = new LearnerPage(page);
    await learner.open();
    await learner.button('Make active: Lifting safely').click();
    await expect(page.getByText(DOUBT)).toBeInViewport();
    await atEverySize(page, () => expect(page.getByText(DOUBT)).toBeVisible());
    await page.reload();
    await expect(activeIn(page)).toContainText('Lifting safely');
  });

  test('recovers when the answer is lost after saving the active course', async ({
    page,
    request,
    signInAs,
  }) => {
    const signIn: SignIn = () => signInAs('learner');
    const token = await signIn();
    const learner = new LearnerPage(page);
    await learner.open();
    // Let the server commit, then deliver only the beginning of its JSON answer.
    await page.route(
      '**/learner-api/me/active-course',
      async (route) => {
        const response = await route.fetch();
        expect(response.ok()).toBe(true);
        await route.fulfill({ contentType: 'application/json', body: '{' });
      },
      { times: 1 },
    );
    await learner.button('Make active: Lifting safely').click();
    await expect(page.getByText(DOUBT)).toBeVisible();
    await expect(activeIn(page)).toContainText('Lifting safely');
    await expectAccountChoice(page, COURSE_IDS.lifting);
    expect(await choicesSaved(request, token)).toBe(1);

    await Promise.all([saved(page), learner.button('Make active: Code of conduct').click()]);
    await expect(page.getByText(DOUBT)).toHaveCount(0);
    await signInAgain(page, signIn);
    await learner.open();
    await expect(activeIn(page)).toContainText('Code of conduct');
    await expectAccountChoice(page, COURSE_IDS.conduct);
    expect(await choicesSaved(request, token)).toBe(2);
  });

  test('works as before with an API that does not keep it', async ({ page, request, signInAs }) => {
    const token = await signInAs('learner');
    await change(request, token, { action: 'no-choices' });
    const learner = new LearnerPage(page);
    await learner.open();
    await learner.button('Make active: Lifting safely').click();
    await page.reload();
    await expect(activeIn(page)).toContainText('Lifting safely');
    await expect(page.getByText(DOUBT)).toHaveCount(0);
    expect(await choicesSaved(request, token)).toBe(0);
  });
});
