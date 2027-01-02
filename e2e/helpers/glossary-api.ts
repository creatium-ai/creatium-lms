import { expect, type APIRequestContext } from '@playwright/test';
import type { GlossaryControl } from '../mock-api/glossary';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Gives one course of the mock API a glossary. */
export async function explain(
  request: APIRequestContext,
  token: string,
  control: GlossaryControl,
): Promise<void> {
  const address = `http://localhost:${MOCK_API_PORT}/__glossary/control`;
  const response = await request.post(address, { params: { token }, data: control });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
