import { expect, type APIRequestContext, type Page, type Request } from '@playwright/test';
import { COURSE_IDS } from '../mock-api/courses';
import type { LearnerPage } from '../pages/learner-page';
import { stored } from './learning';

/** Where this learner left the video, and how long they had watched by then. */
export const RESUMED_AT = 20;
export const REPORT = /\/learner-api\/me\/attempts\/[^/]+\/progress$/;
const CLOSE_SECONDS = 0.5;

export interface Reports {
  /** Resolves once every report the page has sent is answered. */
  answered: () => Promise<void>;
}

/** Follows the reports a page sends. To be called before its video starts. */
export function followReports(page: Page): Reports {
  const open = new Set<Request>();
  page.on('request', (request) => {
    if (REPORT.test(request.url())) {
      open.add(request);
    }
  });
  page.on('requestfinished', (request) => open.delete(request));
  page.on('requestfailed', (request) => open.delete(request));
  return {
    answered: () => expect.poll(() => open.size, { message: 'reports on their way' }).toBe(0),
  };
}

export interface Player {
  page: Page;
  learner: LearnerPage;
  request: APIRequestContext;
  token: string;
  reports: Reports;
}

/** Without the player no report can come any more, so what is stored now is the last word. */
async function closePlayer({ page, learner, reports }: Player): Promise<void> {
  await learner.link('My courses').click();
  await expect(learner.heading('My courses')).toBeVisible();
  // The player sends its last report right after the next page is drawn.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  await reports.answered();
}

/**
 * What the paused video of the fire course played was counted: all of it, and only once. Closes
 * the player. `played` is in seconds of play; left out, it is how far the video got.
 */
export async function expectPlayCounted(player: Player, played?: number): Promise<void> {
  const { learner, request, token } = player;
  const seconds = played ?? (await learner.position()) - RESUMED_AT;
  const attempt = async () => (await stored(request, token, COURSE_IDS.fire)).attempt;
  // The server credits a report only for the time that passed, so this can take a few of them.
  await expect
    .poll(async () => ((await attempt())?.timeSpentSeconds ?? 0) - RESUMED_AT, {
      message: 'all of the play is counted',
    })
    .toBeGreaterThanOrEqual(seconds - CLOSE_SECONDS);
  await closePlayer(player);
  // A double count shows in the claim: the server never credits more than the time that passed.
  const claimed = ((await attempt())?.claimedSeconds ?? 0) - RESUMED_AT;
  expect(claimed, 'the play is counted only once').toBeLessThanOrEqual(seconds + CLOSE_SECONDS);
}
