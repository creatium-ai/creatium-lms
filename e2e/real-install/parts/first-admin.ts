import type { Browser, Page } from '@playwright/test';
import { adminAgain, isAdminKept, keepAdmin } from './kept';
import { createFirstAdmin } from './keycloak';
import { answerFirstSteps, browserFor, enterCode, fillSignIn, FIRST_ADMIN } from './people';
import { bothSizes } from './pictures';
import { expectSetupOpen } from './setup';

/** With the temporary password that the installer's command prints, and a one-time code. */
export async function comeInFirst(page: Page): Promise<void> {
  const password = createFirstAdmin();
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Continue' }).click();
  await fillSignIn(page, FIRST_ADMIN, password);
  const secret = await answerFirstSteps(page, FIRST_ADMIN, (step) =>
    bothSizes(page, `first-admin-${step}`),
  );
  // Setting up the code is not enough: the admin area sends them for a new one.
  await enterCode(page, secret);
  await expectSetupOpen(page);
  await keepAdmin(page, secret);
}

/** The admin in a new window, also for a file that runs by itself on an empty install. */
export async function haveAdmin(browser: Browser): Promise<Page> {
  if (isAdminKept()) {
    return adminAgain(browser);
  }
  const page = await browserFor(browser, FIRST_ADMIN);
  await comeInFirst(page);
  return page;
}
