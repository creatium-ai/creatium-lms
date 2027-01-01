import type { LearnerLayout } from '@open-lms/contracts';
import type { APIRequestContext, Page } from '@playwright/test';
import { expect } from '../../../fixtures/test';
import { MOCK_API_PORT } from '../../../mock-api/personas';

/** What an admin can choose: the name in the file of a picture, and the choices. */
export const CHOICES: readonly { name: string; layout: LearnerLayout }[] = [
  { name: 'standard', layout: { ground: 'picture', text: 'standard', spacing: 'standard' } },
  { name: 'plain-large-roomy', layout: { ground: 'plain', text: 'large', spacing: 'roomy' } },
];

export async function choose(request: APIRequestContext, token: string, layout: LearnerLayout) {
  const saved = await request.put(`http://localhost:${MOCK_API_PORT}/admin/brand/layout`, {
    headers: { authorization: `Bearer ${token}` },
    data: layout,
  });
  expect(saved.ok()).toBe(true);
}

/** Whether a picture is behind the page that is open. */
export const hasPictureBehind = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const frame = document.querySelector('[data-menu]');
    return frame !== null && getComputedStyle(frame, '::before').backgroundImage.includes('url(');
  });

const DRAWING =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300"><rect width="640" height="300" fill="#F3E7D0"/>' +
  '<rect x="220" y="150" width="200" height="16" fill="#10515A"/><rect x="312" y="166" width="16" height="84" fill="#10515A"/>' +
  '<rect x="120" y="170" width="70" height="80" rx="10" fill="#D9A73E"/><rect x="450" y="170" width="70" height="80" rx="10" fill="#D9A73E"/></svg>';

/** The mock API keeps no pictures of lessons, so the one in the lesson is drawn here. */
export const drawLessonPicture = (page: Page): Promise<unknown> =>
  page.route(/\/learner-api\/me\/courses\/.*\/pictures\//, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: DRAWING }),
  );
