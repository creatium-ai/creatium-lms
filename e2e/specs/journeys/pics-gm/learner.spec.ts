import { CollectionEntries } from '@open-lms/contracts';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { GROUP_LESSON, LESSON_GROUPS, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';
import { takePicture } from './take-picture';

const LESSON = `/courses/${MODULE_COURSES.collection}/items/${GROUP_LESSON}`;
const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'paper', theme: 'paper' },
  { look: 'room', theme: 'studio' },
] as const;

test.skip(noMockApi, 'signs in through the mock API');

/**
 * The mock API has one lesson, in which groups look at each other's. Here it answers as the real one
 * does for somebody whose own entries, and groups, are all there is to see.
 */
const onlyOwn = (page: Page, groups: NonNullable<CollectionEntries['groups']>) =>
  page.route(/\/entries(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') {
      return route.fallback();
    }
    const response = await route.fetch();
    const list = CollectionEntries.parse(await response.json());
    const items = list.items.filter((entry) => entry.mine);
    return route.fulfill({ response, json: { ...list, items, groups } });
  });

for (const { look, theme } of LOOKS) {
  test.describe(`pictures in ${look}`, () => {
    let learner: LearnerPage;

    test.beforeEach(async ({ page, request, signInAs }) => {
      learner = new LearnerPage(page);
      await pickTheme(request, await signInAs('it-admin'), theme);
      await signInAs('collection-learner');
    });

    const add = async (plant: string) => {
      await learner.button('Add an entry').click();
      await learner.main.getByRole('textbox', { name: 'Plant' }).fill(plant);
      await learner.button('Save').click();
      await expect(learner.main.getByText(plant, { exact: true })).toBeVisible();
    };

    test('of a group by itself', async ({ page }) => {
      await onlyOwn(page, { mode: 'apart', items: LESSON_GROUPS.slice(0, 1) });
      await learner.open(LESSON);
      const line = learner.main.getByText('You add for North garden. No other group sees it.');
      await expect(line).toBeVisible();
      await add('Lavender');
      await takePicture(page, `groups-5-apart-${look}`, line);
    });

    test("of groups that look at each other's", async ({ page }) => {
      const { main } = learner;
      const filter = main.getByRole('combobox', { name: 'Group', exact: true });
      await learner.open(LESSON);
      const line = main.getByText('You add for North garden. The other groups can read it.');
      await expect(line).toBeVisible();
      await add('Lavender');
      await takePicture(page, `groups-6-visible-${look}`, line);

      await filter.click();
      const south = page.getByRole('option', { name: 'South garden', exact: true });
      await expect(south).toBeVisible();
      await takePicture(page, `groups-7-filter-${look}`, filter);
      await south.click();
      await expect(main.getByText('Lavender', { exact: true })).toHaveCount(0);
      await expect(main.getByText('Marigold')).toBeVisible();
      await takePicture(page, `groups-8-one-group-${look}`, filter);
    });

    test('of somebody without a group', async ({ page }) => {
      await onlyOwn(page, { mode: 'apart', items: [] });
      await learner.open(LESSON);
      const line = learner.main.getByText(/^You have no group here yet/);
      await expect(line).toBeVisible();
      await add('Clover');
      await takePicture(page, `groups-9-no-group-${look}`, line);
    });
  });
}
