import { LEARNER_THEMES } from '@open-lms/contracts';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';

const LESSON = `/courses/${MODULE_COURSES.book}/items/${itemId('book', 1)}`;
const SCREENS = [
  '/learner',
  '/courses',
  `/courses/${MODULE_COURSES.book}`,
  '/analytics',
  '/settings',
];
const CHOICES = [
  ['Behind the pages', 'Plain color'],
  ['Text in lessons', 'Large'],
  ['Line spacing in lessons', 'Roomy'],
] as const;

const wordsOf = (page: Page) =>
  page
    .getByText('Look closely at leaves.')
    .evaluate((words) => Number.parseFloat(getComputedStyle(words).fontSize));
const groundOf = (page: Page) =>
  page.evaluate(
    () => getComputedStyle(document.querySelector('[data-menu]')!, '::before').backgroundImage,
  );

for (const theme of LEARNER_THEMES) {
  test(`a company adjusts its learner pages: ${theme}`, async ({ page, request, signInAs }) => {
    test.slow();
    const admin = await signInAs('it-admin');
    await pickTheme(request, admin, theme);
    await signInAs('book-learner');
    await page.goto(LESSON);
    await expect(page.getByRole('navigation', { name: 'Book contents' })).toBeVisible();
    const before = await wordsOf(page);
    expect(await groundOf(page)).toContain('url(');

    await signInAs('it-admin');
    await page.goto('/admin/brand');
    const card = page.getByRole('region', { name: 'Learner pages' });
    for (const [group, name] of CHOICES) {
      const option = card.getByRole('group', { name: group }).getByRole('button', { name });
      await option.click();
      await expect(option).toHaveAttribute('aria-pressed', 'true');
      await expect(card.getByRole('status')).toHaveText('Saved');
    }
    await expectNoA11yViolations(page);
    await expectNoHorizontalOverflow(page);

    await signInAs('book-learner');
    await page.goto(LESSON);
    await expect(page.getByRole('navigation', { name: 'Book contents' })).toBeVisible();
    expect(await wordsOf(page)).toBeGreaterThan(before);
    for (const screen of [LESSON, ...SCREENS]) {
      await page.goto(screen);
      await expect(page.getByRole('main')).toBeVisible();
      expect(await groundOf(page), screen).toBe('none');
      await expectNoHorizontalOverflow(page);
      await expectNoA11yViolations(page);
    }
  });
}
