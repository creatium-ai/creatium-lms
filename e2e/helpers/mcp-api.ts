import { expect, type APIRequestContext } from '@playwright/test';
import type { McpControl } from '../mock-api/mcp';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Sets for one test whether the mock server has assistants on. */
export async function controlMcp(
  request: APIRequestContext,
  token: string,
  command: McpControl,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__mcp/control`, {
    params: { token },
    data: command,
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
