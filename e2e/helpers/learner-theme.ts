import type { APIRequestContext } from '@playwright/test';
import type { LearnerThemeId } from '@open-lms/contracts';
import { expect } from '../fixtures/test';
import { MOCK_API_PORT } from '../mock-api/personas';

/** The theme an admin picked for every learner. `token` is that of the admin. */
export async function pickTheme(request: APIRequestContext, token: string, theme: LearnerThemeId) {
  const saved = await request.put(`http://localhost:${MOCK_API_PORT}/admin/brand/theme`, {
    headers: { authorization: `Bearer ${token}` },
    data: { theme },
  });
  expect(saved.ok()).toBe(true);
}
