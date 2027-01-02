import type { AiCoachBody, BrandLook, LearnerThemeId } from '@open-lms/contracts';
import type { APIRequestContext, Page } from '@playwright/test';
import { expect } from '../fixtures/test';
import { pickTheme } from '../helpers/learner-theme';
import { MOCK_API_PORT, type Persona } from '../mock-api/personas';

/** How large a page the sample pictures show. */
export const PAGE_SIZE = { width: 1440, height: 900 } as const;

const COACH: AiCoachBody = {
  isOn: true,
  remembers: true,
  name: 'Maya',
  url: 'https://coach.example.org',
};

interface SampleHome {
  page: Page;
  request: APIRequestContext;
  signInAs: (persona: Persona) => Promise<string>;
  theme: LearnerThemeId;
  /** Left out: the standard colors, which the sample pictures have. */
  look?: BrandLook;
}

/** Opens the home of the sample learner in a theme, with a coach and four courses. */
export async function openSampleHome({ page, request, signInAs, theme, look }: SampleHome) {
  const token = await signInAs('it-admin');
  const put = async (path: string, data: object): Promise<void> => {
    const headers = { authorization: `Bearer ${token}` };
    const url = `http://localhost:${MOCK_API_PORT}/admin/${path}`;
    expect((await request.put(url, { headers, data })).ok(), path).toBe(true);
  };
  await pickTheme(request, token, theme);
  await put('ai-coach', COACH);
  if (look) {
    await put('brand/look', look);
  }
  await signInAs('sample-learner');
  await page.goto('/learner');
  await expect(page.getByText('Sales onboarding').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}
