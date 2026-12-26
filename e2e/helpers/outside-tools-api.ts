import { expect, type APIRequestContext } from '@playwright/test';
import type { LtiToolsControl } from '../mock-api/lti-tools';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Sets how the mock install stands for one test: outside tools off, told nothing of people, or none set up. */
export async function controlOutsideTools(
  request: APIRequestContext,
  token: string,
  install: LtiToolsControl,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__lti-tools/control`, {
    params: { token },
    data: { install },
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
