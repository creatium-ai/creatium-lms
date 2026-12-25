import { expect, test } from '@playwright/test';
import { company, googleButton } from './world';

// Runs on the same install, started again without the two settings.
test('no button anywhere without the settings, and no way in by hand', async ({ page }) => {
  for (const path of ['/sign-in', `/${company('Plain Works').slug}`, '/sign-up']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(googleButton(page)).toHaveCount(0);
  }
  const answer = await page.goto('/auth/google/callback?code=x&state=y');
  expect(answer?.status() ?? 0).toBeLessThan(500);
  expect(new URL(page.url()).host).toBe('localhost:3000');
});
