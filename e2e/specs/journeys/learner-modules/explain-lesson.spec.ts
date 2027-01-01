import { LEARNER_THEMES } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { expectTouchTarget } from '../../../helpers/targets';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';

const LESSON = `/courses/${MODULE_COURSES.book}/items/${itemId('book', 1)}`;
const POINT = 'Leaves, needles and bark differ.';

for (const theme of LEARNER_THEMES) {
  test(`a learner asks for a written lesson in short: ${theme}`, async ({
    page,
    request,
    signInAs,
    isMobile,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('book-learner');
    await change(request, token, { action: 'explain-lessons' });
    await page.goto(LESSON);
    const explain = page.getByRole('button', { name: 'Explain this lesson' });
    await expect(explain).toBeVisible();
    if (isMobile) {
      await expectTouchTarget(explain, 'Explain');
    }
    await explain.click();
    await expect(page.getByText(POINT)).toBeVisible();
    await expect(page.getByText(/Written by AI/)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    await page.getByRole('button', { name: 'Hide the explanation' }).click();
    await expect(page.getByText(POINT)).toHaveCount(0);
  });
}

test('nobody is offered it where the company has no AI', async ({ page, signInAs }) => {
  await signInAs('book-learner');
  await page.goto(LESSON);
  await expect(page.getByRole('navigation', { name: 'Book contents' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Explain this lesson' })).toHaveCount(0);
});
