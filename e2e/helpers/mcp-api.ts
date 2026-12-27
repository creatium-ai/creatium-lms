import { expect, type APIRequestContext } from '@playwright/test';
import type { McpSettings, UpdateMcpSettings } from '@open-lms/contracts';
import type { McpControl } from '../mock-api/mcp';
import { MOCK_API_PORT } from '../mock-api/personas';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

/** Sets for one test whether the mock server has assistants on. */
export async function controlMcp(
  request: APIRequestContext,
  token: string,
  command: McpControl,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/__mcp/control`, {
    params: { token },
    data: command,
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}

/** Turns assistants on or off as an admin of the same organisation would, for one test. */
export async function chooseAssistants(
  request: APIRequestContext,
  token: string,
  choice: Partial<UpdateMcpSettings>,
): Promise<void> {
  const admin = token.replace(/^[^~]+/, 'it-admin');
  const call = { headers: { authorization: `Bearer ${admin}` } };
  const now = await request.get(`${MOCK_API_URL}/admin/mcp`, call);
  const { enabled, chatgpt, claude, version } = (await now.json()) as McpSettings;
  const data = { enabled, chatgpt, claude, version, ...choice };
  const saved = await request.patch(`${MOCK_API_URL}/admin/mcp`, { ...call, data });
  expect(saved.ok(), 'mock API took the choice').toBe(true);
}
