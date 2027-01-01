import { expect, type APIRequestContext } from '@playwright/test';
import type { LtiToolChange, LtiToolList } from '@open-lms/contracts';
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

/** The server no longer allows the add-ons that run at this host. */
export async function delistAddon(
  request: APIRequestContext,
  token: string,
  host: string,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__lti-tools/control`, {
    params: { token },
    data: { delist: host },
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}

/** Someone else changes the tool with this name. */
export async function changeToolElsewhere(
  request: APIRequestContext,
  token: string,
  name: string,
  data: LtiToolChange,
): Promise<void> {
  const tools = `http://localhost:${MOCK_API_PORT}/admin/lti/tools`;
  const headers = { authorization: `Bearer ${token}` };
  const { items } = (await (await request.get(tools, { headers })).json()) as LtiToolList;
  const id = items.find((tool) => tool.name === name)?.id;
  const response = await request.patch(`${tools}/${id}`, { headers, data });
  expect(response.ok(), 'mock API changed the tool').toBe(true);
}
