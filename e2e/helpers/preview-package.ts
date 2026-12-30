import type { ItemLaunchResponse } from '@open-lms/contracts';
import type { Page } from '@playwright/test';

/** The packages of a preview are cmi5 ones from here on, which need a browser tab of their own. */
export async function packagesInOwnTab(page: Page): Promise<void> {
  await page.route('**/preview/items/*/open', async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as ItemLaunchResponse;
    if (!answer.scorm) {
      return route.fulfill({ response });
    }
    const { playerUrl, expiresAt } = answer.scorm;
    const launchUrl = playerUrl.replace(/scorm$/, 'cmi5');
    const cmi5 = { launchUrl, launchMethod: 'OwnWindow', expiresAt } as const;
    const json: ItemLaunchResponse = { ...answer, content: { kind: 'cmi5' }, scorm: null, cmi5 };
    return route.fulfill({ response, json });
  });
}
