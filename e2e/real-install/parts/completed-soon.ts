import type { Page, Response } from '@playwright/test';
import { LearnerPage } from '../../pages/learner-page';

const SOON_MS = 15_000;

const savesCompleted = (response: Response): boolean => {
  const request = response.request();
  return (
    request.method() === 'POST' &&
    new URL(request.url()).pathname.endsWith('/statements') &&
    (request.postData() ?? '').includes('/verbs/completed')
  );
};

/**
 * Takes the last step of a cmi5 lesson and gives the seconds from the server's answer to
 * "completed" until the page says so. The answer can come before the click is through, so the
 * clock starts with the answer.
 */
export async function secondsUntilCompleted(
  page: Page,
  lastStep: () => Promise<void>,
): Promise<string> {
  const shown = page.waitForResponse(savesCompleted).then(async (saved) => {
    const savedAt = performance.now();
    if (!saved.ok()) {
      throw new Error(`the server refused "completed": ${saved.status()}`);
    }
    await new LearnerPage(page).completed.waitFor({ timeout: SOON_MS });
    return performance.now() - savedAt;
  });
  const [took] = await Promise.all([shown, lastStep()]);
  return (took / 1000).toFixed(1);
}
