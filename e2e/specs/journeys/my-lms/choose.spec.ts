import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectDrawnTouchSize } from '../../../helpers/targets';

test.skip(noMockApi, 'needs a person of the mock API with two LMSs');

const CHOOSE = '/account/lms/choose';

test('someone with two LMSs chooses one, the last one opened first', async ({ page, signInAs }) => {
  await signInAs('two-lms');
  await page.goto(CHOOSE);
  await expect(page.getByRole('heading', { name: 'Choose your LMS' })).toBeVisible();
  const rows = page.getByRole('list').getByRole('link');
  await expect(rows).toHaveText([/North School.*Admin/, /Cedar Health Training.*Learner/]);
  await atEverySize(page, async () => {
    await expectDrawnTouchSize(rows.last(), 'an LMS');
  });
  await rows.first().click();
  await expect(page).toHaveURL('/admin');
});

test('someone with one LMS goes straight in', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(CHOOSE);
  await expect(page).toHaveURL('/admin');
});
