import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectDrawnTouchSize } from '../../../helpers/targets';

test.skip(noMockApi, 'needs a person of the mock API with two LMSs');

const CHOOSE = '/account/lms/choose';

test('someone with two LMSs chooses one', async ({ page, signInAs }) => {
  await signInAs('two-lms');
  await page.goto(CHOOSE);
  await expect(page.getByRole('heading', { name: 'Choose your LMS' })).toBeVisible();
  const rows = page.getByRole('list').getByRole('link');
  await expect(rows).toHaveText([/Cedar Health Training.*Learner/, /North School.*Admin/]);
  await atEverySize(page, async () => {
    await expectDrawnTouchSize(rows.last(), 'an LMS');
  });
  await rows.last().click();
  await expect(page).toHaveURL('/admin');
});

test('someone with one LMS goes straight in', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto(CHOOSE);
  await expect(page).toHaveURL('/admin');
});
