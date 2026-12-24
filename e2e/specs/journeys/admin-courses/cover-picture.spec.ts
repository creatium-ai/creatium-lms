import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow, expectNoVerticalScroll } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage } from '../../../pages/courses-page';

const LEARN = ['Open a call with a question that matters', 'Stay calm when a buyer pushes back'];
const PAGE = 'https://learn.example.org/discovery-calls';
const SAVED = /Course saved as a draft/;
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

test.skip(noMockApi, 'signs in through the mock API');

for (const size of [WIDE, PHONE]) {
  test(`an author chooses a picture and says what people learn, at ${size.width}`, async ({
    page,
    signInAs,
  }) => {
    await page.setViewportSize(size);
    const courses = new CoursesPage(page);
    await signInAs('author');
    await courses.open('/admin/courses/new');
    if (size === WIDE) {
      await expectNoVerticalScroll(page);
    }
    await courses.field('Course name').fill('Discovery calls');
    await courses.field('What will people learn').fill(LEARN.join('\n'));

    const radios = courses.covers.getByRole('radio');
    await expect(radios).toHaveCount(0);
    await courses.openCovers();
    await expect(radios).toHaveCount(5);
    await expect(courses.button('Upload your own picture')).toBeInViewport({ ratio: 1 });
    await expect(courses.covers.getByRole('img').first()).toBeInViewport({ ratio: 0.9 });
    await expect(radios.first()).toBeChecked();
    await radios.nth(2).check();
    const chosen = await courses.pictureIn(courses.covers.locator('label').nth(2));
    await expect.poll(() => courses.pictureIn(courses.main)).toBe(chosen);
    await expectNoHorizontalOverflow(page);
    await expectSound(page);

    await courses.button('Next: add content').click();
    await courses.addPage(PAGE);
    await courses.toPreview('Discovery calls');
    await expect.poll(() => courses.pictureIn(courses.details)).toBe(chosen);
    await courses.button(/^Save/).click();
    await expect(courses.main.getByText(SAVED)).toBeVisible();
    for (const line of LEARN) {
      await expect(courses.main.getByText(line)).toBeVisible();
    }
    await expect.poll(() => courses.pictureIn(courses.main)).toBe(chosen);

    await courses.open();
    await expect.poll(() => courses.pictureIn(courses.course('Discovery calls'))).toBe(chosen);
  });
}

test('the arrow keys choose, and a reload keeps the choice', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.open('/admin/courses/new');
  await courses.field('Course name').fill('Discovery calls');
  const radios = courses.covers.getByRole('radio');
  await courses.openCovers();
  await expect(radios.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(radios.nth(1)).toBeChecked();
  await expect(radios.nth(1)).toBeFocused();
  const name = await radios.nth(1).getAttribute('aria-label');
  await page.keyboard.press('Tab');
  await expect(courses.button('Upload your own picture')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(radios).toHaveCount(0);
  await expect(courses.button('Change cover picture')).toBeFocused();

  await page.reload();
  await courses.openCovers();
  await expect(courses.covers.getByRole('radio', { name: name ?? '', exact: true })).toBeChecked();
});

test('an uploaded picture is the course’s own, and can be changed later', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.open('/admin/courses/new');
  await courses.field('Course name').fill('Discovery calls');
  const picture = await page.screenshot();
  await courses.openCovers();
  await courses.uploadCover(picture);
  await expect(courses.covers.getByRole('radio')).toHaveCount(5);
  await expect(courses.covers.getByRole('radio', { name: 'Your own picture' })).toBeChecked();
  await expect(courses.button('Upload your own picture')).toBeVisible();

  await courses.button('Next: add content').click();
  await courses.addPage(PAGE);
  await courses.toPreview('Discovery calls');
  await courses.button(/^Save/).click();
  await expect(courses.main.getByText(SAVED)).toBeVisible();
  await expect
    .poll(() => courses.pictureIn(courses.main))
    .toMatch(/^\/admin-api\/courses\/.+\/picture\?v=/);

  await courses.openTab('Details');
  await courses.link('Edit details').click();
  await courses.openCovers();
  await expect(courses.covers.getByRole('radio', { name: 'Your own picture' })).toBeChecked();
  await courses.covers.getByRole('radio').first().check();
  await courses.button('Save changes').click();
  await expect(courses.main.getByRole('tab', { name: 'Course' })).toBeVisible();
  await expect.poll(() => courses.pictureIn(courses.main)).not.toContain('/admin-api/');
});
