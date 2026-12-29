import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { controlCourses, publishElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH } from '../../../pages/courses-page';
import { ModulesPage } from '../../../pages/modules-page';

const ID = COURSES.divided;
const LIVE = /learners get what you change as soon as you save it/;

test.skip(noMockApi, 'signs in through the mock API');

test('a draft that someone else published is saved on purpose, with what was typed', async ({
  page,
  request,
  signInAs,
}) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const token = await signInAs('author');
  await modules.open(ID);
  await modules.name(1).fill('Before you start');
  await publishElsewhere(request, token, ID);
  await modules.next.click();

  const message = courses.main.getByRole('alert');
  await expect(message).toContainText('Someone else published this course in the meantime');
  await expect(message).toBeFocused();
  await expect(courses.main.getByText(LIVE)).toBeVisible();
  await expect(modules.name(1)).toHaveValue('Before you start');
  await expect(modules.next).toHaveCount(0);
  await expectClearOfTabs(message);
  await expectSound(page);

  await courses.button('Save changes').click();
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}/${ID}$`));
  await modules.open(ID);
  await expect(modules.name(1)).toHaveValue('Before you start');
});

test('lessons someone changed are shown before they are published', async ({
  page,
  request,
  signInAs,
}) => {
  const { courses } = new ModulesPage(page);
  const token = await signInAs('author');
  await courses.open(`${COURSES_PATH}/${ID}/publish`);
  await expect(courses.heading('Review and publish')).toBeVisible();
  // On its own, as the second of a quick pair counts as a double tap.
  await courses.main.getByRole('region', { name: 'Curriculum' }).click();
  const title = 'Added meanwhile';
  await controlCourses(request, token, { op: 'add_module', id: ID, title });
  await courses.button('Publish').click();

  const message = courses.main.getByRole('alert').first();
  await expect(message).toHaveText('Someone changed the lessons. Look again, then publish.');
  await expect(message).toBeInViewport();
  await expect(courses.main.getByText(title)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${ID}/publish$`));
  await expectSound(page);

  await courses.button('Publish').click();
  await expect(page).toHaveURL(new RegExp(`${ID}/published$`));
});
