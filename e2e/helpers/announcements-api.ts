import { expect, type APIRequestContext } from '@playwright/test';
import type { AnnouncementControl } from '../mock-api/announcements';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Gives one course of the mock API some announcements. */
export async function announce(
  request: APIRequestContext,
  token: string,
  control: AnnouncementControl,
): Promise<void> {
  const address = `http://localhost:${MOCK_API_PORT}/__announcements/control`;
  const response = await request.post(address, { params: { token }, data: control });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
