import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { changeElsewhere, uploadCoverElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH, CoursesPage } from '../../../pages/courses-page';

const ID = COURSES.link;
const FORM = `${COURSES_PATH}/${ID}/edit`;
const UPLOADED = new RegExp(`/admin-api/courses/${ID}/picture`);

test.skip(noMockApi, 'signs in through the mock API');

test('a picture someone else uploaded stays until a photo is saved over it on purpose', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.open(FORM);
  await courses.openCovers();
  const radios = courses.covers.getByRole('radio');
  await radios.nth(2).check();
  const mine = await courses.pictureIn(courses.covers);
  // A picture of the page is as good as any.
  await uploadCoverElsewhere(request, token, ID, await courses.covers.screenshot());
  await courses.button('Save changes').click();

  const message = courses.main.getByRole('alert').filter({ hasText: 'Someone else' });
  await expect(message).toContainText('Cover picture is now one that someone else uploaded.');
  await expect(message).toContainText('Save again to replace theirs.');
  await expectClearOfTabs(message);
  await expect.poll(() => courses.pictureIn(courses.covers)).toBe(mine);
  // A press outside of the pictures closes them.
  await courses.openCovers();
  const theirs = courses.covers.getByRole('radio', { name: 'Your own picture' });
  await expect(theirs).not.toBeChecked();
  await expectSound(page);

  await theirs.check();
  await courses.button('Save changes').click();
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}/${ID}\\?changed=1$`));
  await expect.poll(() => courses.pictureIn(courses.main)).toMatch(UPLOADED);
});

test('a category someone else chose is shown before another takes its place', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await changeElsewhere(request, token, COURSES.draft, { category: 'Safety' });
  await courses.open(FORM);
  await changeElsewhere(request, token, ID, { category: 'Field sales' });
  await courses.button('Safety').click();
  await courses.button('Save changes').click();

  const message = courses.main.getByRole('alert').filter({ hasText: 'This course is in' });
  await expect(message).toContainText('This course is in “Field sales” now');
  await expectClearOfTabs(message);
  await expectSound(page);

  await courses.button('Safety').click();
  await courses.button('Save changes').click();
  await courses.openTab('Details');
  await expect(courses.details.getByText('Safety')).toBeVisible();
});
