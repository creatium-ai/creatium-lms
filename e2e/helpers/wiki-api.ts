import { expect, type APIRequestContext } from '@playwright/test';
import type { WikiControl } from '../mock-api/course-wiki';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Gives one course of a learner in the mock API a wiki. */
export async function giveWiki(
  request: APIRequestContext,
  token: string,
  control: WikiControl,
): Promise<void> {
  const address = `http://localhost:${MOCK_API_PORT}/__wiki/control`;
  const response = await request.post(address, { params: { token }, data: control });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
