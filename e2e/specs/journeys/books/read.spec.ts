import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectTouchTarget } from '../../../helpers/targets';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';

test('read a book, return to a subchapter and finish the lesson', async ({ page, signInAs }) => {
  await signInAs('book-learner');
  await page.goto(
    '/courses/' + MODULE_COURSES.book + '/items/' + itemId('book', 1) + '?chapter=old',
  );
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const finish = button('I have finished');
  const next = button('Next: 1.1 Needles');
  await expect(next).toBeVisible();
  await expect(page.getByText('Written lesson', { exact: true }).first()).toBeVisible();
  await expectTouchTarget(next, 'Next chapter');
  await expect(finish).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  const summary = page.getByText('Contents', { exact: true });
  if ((page.viewportSize()?.width ?? 0) <= 600) {
    await summary.click();
    await button('1.1 Needles').click();
    await expect(button('1 Leaves')).toBeHidden();
  } else {
    await next.click();
  }
  const needles = page.getByRole('heading', { name: '1.1 Needles' });
  await expect(needles).toBeFocused();
  await page.reload();
  await expect(needles).toBeVisible();
  await needles.focus();
  await page.keyboard.press('ArrowRight');
  await expect(finish).toBeVisible();
  await page.goBack();
  await expect(needles).toBeVisible();
  await expect(finish).toHaveCount(0);
  await page.goForward();
  await expect(page.getByRole('heading', { name: '2 Bark' })).toBeFocused();
  await finish.click();
  await expect(finish).toHaveCount(0);
});
