import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test as interrupted } from '../../../fixtures/learner';
import { expect, test } from '../../../fixtures/test';
import { controlCourses, courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { AdminShellPage } from '../../../pages/admin-shell-page';
import { CoursesPage, KEPT_COURSE_KEY } from '../../../pages/courses-page';

const NAME = 'Price talk';
const ABOUT = 'How to answer when a customer says the price is too high.';
const PAGE = 'https://learn.example.org/price-talk';
const RESTORED = 'Your unfinished course is back as you left it.';

test.skip(noMockApi, 'signs in through the mock API');

test('an unfinished course is back after leaving the page, until it is saved', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const shell = new AdminShellPage(page);
  const notice = courses.main.getByRole('status').filter({ hasText: RESTORED });
  const item = courses.main.getByText('learn.example.org/price-talk', { exact: true });
  const kept = (): Promise<string | null> =>
    page.evaluate((key) => window.sessionStorage.getItem(key), KEPT_COURSE_KEY);
  /** The menu is a rail on a wide screen, and behind a button on a phone. */
  const menuTo = async (name: string): Promise<void> => {
    if (isMobile) {
      await shell.openMenuButton.click();
    }
    await shell.menuLink(name).click();
  };
  const startNewCourse = async (): Promise<void> => {
    await menuTo('Courses');
    await courses.button('New course').click();
  };
  await signInAs('admin');
  await courses.open();

  await test.step('a name, a description and an item are typed on two steps', async () => {
    await courses.button('New course').click();
    await courses.field('Course name').fill(NAME);
    await courses.field('Description').fill(ABOUT);
    await expect(notice).toHaveCount(0);
    await courses.button('Next: add content').click();
    await courses.addPage(PAGE);
    await expect(item).toBeVisible();
  });

  await test.step('another page is opened; coming back finds all of it, and says so', async () => {
    // The steps have no menu, so it is left by its address.
    page.once('dialog', (dialog) => void dialog.accept());
    await page.goto('/admin/people');
    await expect(shell.heading('People')).toBeVisible();
    await startNewCourse();
    await expect(courses.heading(NAME)).toBeVisible();
    await expect(item).toBeVisible();
    await expect(notice).toBeVisible();
    if (isMobile) {
      await expectTouchTarget(courses.button('Start again'), 'Start again');
    }
    await expectSound(page);
  });

  await test.step('the browser goes Back out of the page, and Forward into it again', async () => {
    await page.goBack();
    await expect(courses.heading('Your courses')).toBeVisible();
    await page.goForward();
    await expect(item).toBeVisible();
    await expect(notice).toBeVisible();
    await courses.button('Back').click();
    await expect(courses.field('Course name')).toHaveValue(NAME);
    await expect(courses.field('Description')).toHaveValue(ABOUT);
  });

  await test.step('a reload asks first, then brings the same step back', async () => {
    const asked: string[] = [];
    page.once('dialog', (dialog) => {
      asked.push(dialog.type());
      void dialog.accept();
    });
    await page.reload();
    expect(asked).toEqual(['beforeunload']);
    await expect(courses.field('Course name')).toHaveValue(NAME);
    await expect(courses.field('Description')).toHaveValue(ABOUT);
    await expect(notice).toBeVisible();
    await expectSound(page);
  });

  await test.step('once the course is saved, nothing of it is kept', async () => {
    await courses.button('Next: add content').click();
    // Two quick presses on the step buttons count as a double tap, so one lands elsewhere first.
    await item.click();
    await courses.button('Next: review').click();
    await expect(courses.main.getByText(ABOUT)).toBeVisible();
    await expectSound(page);
    expect(await kept()).toContain(NAME);
    await item.click();
    await courses.button('Save as draft').click();
    await expect(courses.main.getByText(/Course saved as a draft/)).toBeVisible();
    expect(await kept()).toBeNull();
    await startNewCourse();
    await expect(courses.heading('Name your course')).toBeVisible();
    await expect(courses.field('Course name')).toHaveValue('');
    await expect(notice).toHaveCount(0);
  });
});

test('the first step is back after the browser goes Back and Forward', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const notice = courses.main.getByRole('status').filter({ hasText: RESTORED });
  await signInAs('author');
  await courses.open();
  await courses.button('New course').click();
  await courses.field('Course name').fill(NAME);

  await test.step('Back leaves, and Forward finds the name again', async () => {
    await page.goBack();
    await expect(courses.heading('Your courses')).toBeVisible();
    await page.goForward();
    await expect(courses.field('Course name')).toHaveValue(NAME);
    await expect(notice).toBeVisible();
  });

  await test.step('starting again empties the form and takes the notice away', async () => {
    await courses.button('Start again').click();
    await expect(courses.field('Course name')).toHaveValue('');
    await expect(notice).toHaveCount(0);
    await expect(courses.heading('Name your course')).toBeFocused();
    await page.goBack();
    await page.goForward();
    await expect(courses.heading('Name your course')).toBeVisible();
    await expect(courses.field('Course name')).toHaveValue('');
    await expect(notice).toHaveCount(0);
  });
});

test('its address opened again opens the step it was left on', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const notice = courses.main.getByRole('status').filter({ hasText: RESTORED });
  await signInAs('author');
  await courses.startCourse(NAME);
  await courses.addPage(PAGE);
  await courses.toPreview(NAME);

  page.once('dialog', (dialog) => void dialog.accept());
  await page.goto('/admin/courses/new');
  await expect(notice).toBeVisible();
  await expect(courses.button(/^Save (as )?draft$/)).toBeVisible();
  await expect(page).toHaveURL(/step=preview$/);
});

test('the next person to sign in in the same tab starts from an empty form', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const notice = courses.main.getByRole('status').filter({ hasText: RESTORED });
  const kept = (): Promise<string | null> =>
    page.evaluate((key) => window.sessionStorage.getItem(key), KEPT_COURSE_KEY);
  await signInAs('author');
  await courses.open();
  await courses.button('New course').click();
  await courses.field('Course name').fill(NAME);
  await page.goBack();
  await expect(courses.heading('Your courses')).toBeVisible();
  expect(await kept()).toContain(NAME);

  await signInAs('admin');
  await courses.open();
  await courses.button('New course').click();
  await expect(courses.heading('Name your course')).toBeVisible();
  await expect(courses.field('Course name')).toHaveValue('');
  await expect(notice).toHaveCount(0);
  await expect.poll(kept).toBeNull();
});

/** Saves the draft, and reloads once the server has saved it but before its answer arrives. */
async function saveWithoutAnswer(page: Page, courses: CoursesPage): Promise<void> {
  let answered = false;
  await page.route('**/admin/courses/new**', async (route) => {
    if (!route.request().headers()['next-action']) {
      await route.continue();
      return;
    }
    // Let the action finish, but hold its response until the reload cancels the request.
    const response = await route.fetch();
    answered = response.ok();
  });
  await courses.button(/^Save (as )?draft$/).click();
  await expect.poll(() => answered).toBe(true);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
}

interrupted(
  'reload after the server saves but before its answer arrives',
  async ({ pageExpecting, signInAs }) => {
    const page = await pageExpecting([
      /^request failed: \S+\/admin\/courses\/new\?step=preview \(net::ERR_ABORTED\)$/,
    ]);
    const courses = new CoursesPage(page);
    await signInAs('admin');
    await courses.startCourse('Interrupted draft');
    await courses.addPage(PAGE);
    await courses.toPreview('Interrupted draft');

    await saveWithoutAnswer(page, courses);
    await expect(courses.main.getByText(/may already be in your list as a draft/)).toBeVisible();
    await expect(courses.button('Start again')).toBeVisible();
    await expect(courses.main.getByRole('link', { name: 'View courses' })).toBeVisible();

    // Saving again finds that draft, puts what was typed into it, and makes no second one.
    await page.unroute('**/admin/courses/new**');
    await courses.button(/^Save (as )?draft$/).click();
    await expect(courses.main.getByText(/Course saved as a draft/)).toBeVisible();
    await expect(courses.link(/^learn\.example\.org\/price-talk/)).toBeVisible();
    await courses.open();
    await expect(courses.heading('Your courses')).toBeVisible();
    await courses.search.fill('Interrupted draft');
    await expect(courses.main.getByText('Interrupted draft', { exact: true })).toHaveCount(1);
  },
);

interrupted(
  'saving again after a lost answer leaves a colleague’s draft of the same name alone',
  async ({ pageExpecting, signInAs, request }) => {
    const page = await pageExpecting([
      /^request failed: \S+\/admin\/courses\/new\?step=preview \(net::ERR_ABORTED\)$/,
    ]);
    const courses = new CoursesPage(page);
    const colleagues = randomUUID();
    const token = await signInAs('author');
    await courses.startCourse(NAME);
    await courses.addPage(PAGE);
    await courses.toPreview(NAME);
    // Made first, so it is also the first of that name in the list.
    await controlCourses(request, token, { op: 'draft', id: colleagues, title: NAME });

    await saveWithoutAnswer(page, courses);
    await page.unroute('**/admin/courses/new**');
    await courses.button(/^Save (as )?draft$/).click();
    await expect(courses.main.getByText(/Course saved as a draft/)).toBeVisible();
    await expect(courses.link(/^learn\.example\.org\/price-talk/)).toBeVisible();

    const touched = (await courseRequests(request, token)).filter((line) =>
      line.includes(colleagues),
    );
    expect(touched).toEqual([]);
    await courses.open();
    await courses.search.fill(NAME);
    await expect(courses.main.getByText(NAME, { exact: true })).toHaveCount(2);
  },
);

test('the name error goes while a name is typed', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.open('/admin/courses/new');
  await courses.button('Next: add content').click();
  await expect(courses.field('Course name')).toHaveAttribute('aria-invalid', 'true');
  await courses.field('Course name').pressSequentially('P');
  await expect(courses.field('Course name')).not.toHaveAttribute('aria-invalid', 'true');
  await expectSound(page);
});
