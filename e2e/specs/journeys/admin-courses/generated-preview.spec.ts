import { expect, test } from '../../../fixtures/test';
import { controlCourses, courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'uses a mock picture service only');

test('a generated course picture stays private until Save changes', async ({
  page,
  request,
  signInAs,
}) => {
  test.setTimeout(160_000);
  const courses = new CoursesPage(page);
  const token = await signInAs('it-admin');
  const id = COURSES.link;
  const edit = '/admin/courses/' + id + '/edit';
  const saved = 'PUT /courses/' + id + '/picture';
  const uploads = async () =>
    (await courseRequests(request, token)).filter((call) => call === saved).length;
  const preview = courses.main.getByText('Preview only. Choose Save changes to use this picture.', {
    exact: true,
  });
  await courses.open('/admin/settings/ai');
  await courses.main.getByLabel('API key', { exact: true }).fill('test-key-0001');
  await courses.button('Save').click();
  await expect(courses.main.getByText('Saved, ends in 0001', { exact: true })).toBeVisible();

  await courses.open(edit);
  const before = await courses.pictureIn(courses.covers);
  const generate = async () => {
    await courses.openCovers();
    await courses.button('Make a picture').click();
    await expect(preview).toBeVisible({ timeout: 45000 });
    expect(await courses.pictureIn(courses.covers)).toMatch(/^data:image\/webp/);
    expect(await uploads()).toBe(0);
  };
  await generate();
  await courses.link('Cancel').click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/admin/courses/' + id);
  await courses.open(edit);
  expect(await courses.pictureIn(courses.covers)).toBe(before);
  await generate();
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(preview).toHaveCount(0);
  expect(await courses.pictureIn(courses.covers)).toBe(before);

  await generate();
  await controlCourses(request, token, { op: 'fail', mode: 'broken' });
  try {
    await courses.button('Save changes').click();
    await expect(courses.main.getByRole('alert').filter({ hasText: /\S/ }).first()).toBeVisible();
    await expect(preview).toBeVisible();
    expect(await uploads()).toBe(0);
  } finally {
    await controlCourses(request, token, { op: 'fail', mode: null });
  }
  await courses.button('Save changes').click();
  await expect.poll(uploads).toBe(1);
  await expect(page).toHaveURL((url) => url.pathname === '/admin/courses/' + id);
  await courses.open(edit);
  expect(await courses.pictureIn(courses.covers)).toContain('/picture?v=');
});
